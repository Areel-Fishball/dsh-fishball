/**
 * Presets for Project sessions as DSH's own presets (DESIGN §50.6), and the page's and the board's side (§50.1 deletion, §50.5).
 * Techniques: EP (readers, sorts), DT (route requests), ST (changed, removed while in use and not, unreadable, deleted twice).
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { RUNTIME } from 'fishball-test-helpers/runtime'
import { isProjectPreset, nativeIdOf, PROJECT_ROWS } from '../src/presets/native.js'
import { document, refused, ROOT, TREE, world } from './presets/world.mjs'

const { registerPresetRoutes } = await importBound(path.join(import.meta.dirname, '..', 'src', 'presets', 'routes.js'))
const settled = () => new Promise((resolve) => setTimeout(resolve, 20))
const textOf = (definition) => definition.plugins.at(-1).config.text
const AT = Object.freeze({ projectId: 'p_own', name: 'ui' })

test('PRE-NATIVE-EP a kind for Project sessions is declared in DSH with the rows of fishball-project and its text, and nothing else is', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  await own.save('general', { for: 'projects' })
  await own.save('ui')
  assert.equal(w.dsh.now.size, 0)
  await own.save('ui', { for: 'projects', title: 'UI work', when: 'For pages.', body: 'Draw {{first}}.' })
  await (await w.main()).save('ui', { for: 'projects', title: 'UI of all' })
  await settled()
  assert.deepEqual([...w.dsh.now.keys()].sort(), [nativeIdOf(AT), nativeIdOf({ projectId: ROOT, name: 'ui' })].sort())
  const { name, description, plugins } = w.dsh.now.get(nativeIdOf(AT))
  assert.deepEqual([name, description], ['UI work · Own', 'For pages.'])
  assert.deepEqual(plugins.slice(0, -1), PROJECT_ROWS)
  assert.equal(plugins.at(-1).name, 'fishball-core/preset-text')
  assert.ok(textOf({ plugins }).includes('UI work') && textOf({ plugins }).endsWith('Draw {{first}}.'))
  assert.ok(isProjectPreset('fishball-project') && isProjectPreset(nativeIdOf(AT)) && !isProjectPreset('fishball') && !isProjectPreset(undefined))
})

test('PRE-NATIVE-EP the rows are the ones of cordis.patch.yml', async () => {
  const text = (await readFile(path.join(import.meta.dirname, '..', 'cordis.patch.yml'), 'utf8')).replaceAll('!!js ', '')
  const { parse } = await import(pathToFileURL(path.join(RUNTIME, 'yaml', 'dist', 'index.js')).href)
  const rows = parse(text, { logLevel: 'error' }).flatMap((entry) => entry.insert ?? [])
  assert.deepEqual(rows.find(({ id }) => id === 'preset-fishball-project').config.plugins, PROJECT_ROWS)
})

test('PRE-NATIVE-ST a changed one is declared anew, an unchanged one is not', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  await own.save('ui', { for: 'projects' })
  await own.call('list')
  await settled()
  assert.equal(w.dsh.all.length, 1)
  assert.equal((await own.call('save', { name: 'ui', for: 'projects', body: 'New.' })).ok, true)
  await settled()
  assert.deepEqual([w.dsh.all.length, textOf(w.dsh.now.get(nativeIdOf(AT))).endsWith('New.')], [2, true])
})

test('PRE-NATIVE-ST a removed one stays declared while a Project has it, is offered nowhere, and goes with that Project', async (t) => {
  const w = await world(t)
  const near = await w.project('p_near')
  const at = { projectId: 'p_near', name: 'ui' }
  await near.save('ui', { for: 'projects' })
  w.board.chosen = { p_own: at }
  assert.equal((await near.call('remove', { name: 'ui', for: 'projects' })).ok, true)
  refused(await near.call('remove', { name: 'ui', for: 'projects' }), 'not-found')
  assert.deepEqual((await near.call('list')).presets, [])
  assert.equal(await w.presets.member.choose({ parentId: 'p_near', name: 'ui' }), undefined)
  assert.equal(await w.presets.composedWith('p_own'), nativeIdOf(at))
  assert.equal(w.dsh.now.has(nativeIdOf(at)), true)
  const again = await world(t, { home: w.home })
  await settled()
  assert.equal(again.dsh.now.has(nativeIdOf(at)), true, 'also after a restart')
  w.board.chosen = {}
  await w.presets.member.removeProjects(['p_own'])
  await settled()
  assert.deepEqual([w.dsh.now.size, await w.files()], [0, []])
})

test('PRE-NATIVE-ST one that no Project has goes at once; while the board cannot be read, it stays', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  for (const [chosen, left] of [[{}, 0], [undefined, 1]]) {
    await own.save('ui', { for: 'projects' })
    w.board.chosen = chosen
    assert.equal((await own.call('remove', { name: 'ui', for: 'projects' })).ok, true)
    await settled()
    assert.equal(w.dsh.now.size, left)
  }
  await own.save('ui', { for: 'projects', title: 'Once more' })
  assert.equal((await own.found('ui', 'projects'))[0].title, 'Once more')
})

test('PRE-NATIVE-ST a file that cannot be read keeps the declaration for its sessions, and starts no new one', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  await own.save('ui', { for: 'projects', body: 'Good.' })
  w.board.chosen = { p_own: AT }
  await settled()
  await w.place('p_own', 'project', 'ui', 'no front matter')
  await own.call('list')
  await settled()
  assert.ok(textOf(w.dsh.now.get(nativeIdOf(AT))).endsWith('Good.'))
  await assert.rejects(w.presets.composedWith('p_own'), (error) => error.code === 'preset-unreadable' && error.message.includes('fishball/presets/p_own/project/ui/PRESET.md'))
  const again = await world(t, { home: w.home })
  await settled()
  assert.deepEqual(again.dsh.now.get(nativeIdOf(AT)).plugins, PROJECT_ROWS, 'after a restart without a text of its own')
  await w.place('p_own', 'project', 'ui', document({ name: 'ui', body: 'Mended.' }))
  assert.equal(await w.presets.composedWith('p_own'), nativeIdOf(AT))
  assert.ok(textOf(w.dsh.now.get(nativeIdOf(AT))).endsWith('Mended.'))
})

test('PRE-CHOOSE-EP a new Project gets the nearest one of that name from its parent up, for Project sessions only', async (t) => {
  const w = await world(t)
  await (await w.main()).save('ui', { for: 'projects' })
  await (await w.project('p_far')).save('ui', { for: 'projects' })
  await (await w.project('p_side')).save('work-only')
  const choose = (parentId, name) => w.presets.member.choose({ parentId, name })
  assert.deepEqual(await choose('p_near', 'ui'), { projectId: 'p_far', name: 'ui' })
  assert.deepEqual(await choose(ROOT, 'ui'), { projectId: ROOT, name: 'ui' })
  for (const name of ['work-only', 'general', 'nobody', 7]) assert.equal(await choose('p_side', name), undefined)
  assert.equal(await w.presets.composedWith('p_own'), undefined, 'a Project without one has Fishball\'s own')
})

// ---------------------------------------------------------------- the page's route

async function routed(t) {
  const w = await world(t)
  let route
  registerPresetRoutes({ connection: { fetch: { register(given) { route = given } } } }, w.presets)
  const answer = async (request) => { const response = await route.fetch(request); return [response.status, await response.json()] }
  const url = `http://localhost${route.path}`
  return {
    w,
    get: (projectId) => answer(new Request(`${url}${projectId === undefined ? '' : `?projectId=${projectId}`}`)),
    post: (body) => answer(new Request(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })),
  }
}

test('PRE-PAGE-EP GET gives the chain and every preset of it, sees a file edited by hand, and names an unreadable one', async (t) => {
  const { w, get } = await routed(t)
  await (await w.project('p_own')).save('talk', { for: 'projects', body: '长'.repeat(400) })
  await (await w.main()).save('general')
  await (await w.project('p_side')).save('sibling')
  await w.place(ROOT, 'work', 'by-hand', document({ name: 'by-hand' }))
  await w.place('p_near', 'work', 'broken', 'no front matter')
  const [status, { ok, projects, presets, unreadable }] = await get('p_own')
  assert.deepEqual([status, ok], [200, true])
  assert.deepEqual(projects.map(({ id, name }) => [id, name]), [['p_own', 'Own'], ['p_near', 'Near'], ['p_far', 'Far'], [ROOT, 'Everything']])
  assert.deepEqual(presets.map(({ projectId, reader, name }) => [projectId, reader, name]).sort(), [[ROOT, 'work', 'by-hand'], [ROOT, 'work', 'general'], ['p_own', 'project', 'talk']])
  assert.equal(presets.find(({ name }) => name === 'talk').body.length, 400)
  assert.deepEqual(unreadable, ['fishball/presets/p_near/work/broken/PRESET.md'])
})

for (const projectId of [undefined, 'p_unknown', '../keep']) {
  caseTest('PRE-PAGE-EP', `GET ${projectId}`, 'a Project the board does not have is not found', async (t) => {
    const { get } = await routed(t)
    assert.deepEqual(await get(projectId), [404, { ok: false, code: 'unknown-project' }])
  })
}

test('PRE-PAGE-ST POST deletes one of the Project\'s own, once; not one from above or for the other reader', async (t) => {
  const { w, get, post } = await routed(t)
  await (await w.project('p_own')).save('a')
  await (await w.main()).save('above')
  const a = { projectId: 'p_own', reader: 'work', remove: 'a' }
  for (const other of [{ ...a, remove: 'above' }, { ...a, reader: 'project' }]) assert.deepEqual(await post(other), [409, { ok: false, code: 'not-found' }])
  assert.deepEqual(await post(a), [200, { ok: true }])
  assert.deepEqual(await post(a), [409, { ok: false, code: 'not-found' }])
  assert.deepEqual((await get('p_own'))[1].presets.map(({ name }) => name), ['above'])
  assert.deepEqual(await w.files(), ['p_default/work/above'])
})

test('PRE-PAGE-DT an archived Project\'s presets are shown and not deleted; a malformed request is refused', async (t) => {
  const { w, get, post } = await routed(t)
  await (await w.project('p_own')).save('a')
  w.board.projects = TREE.map((project) => (project.id === 'p_own' ? { ...project, archived: true } : project))
  const a = { projectId: 'p_own', reader: 'work', remove: 'a' }
  assert.deepEqual(await post(a), [409, { ok: false, code: 'archived' }])
  assert.equal((await get('p_own'))[1].presets.length, 1)
  for (const body of ['not json', 'null', {}, { ...a, remove: 1 }, { ...a, reader: undefined }, { ...a, projectId: undefined }]) {
    assert.deepEqual(await post(body), [400, { ok: false, code: 'invalid-arguments' }], JSON.stringify(body))
  }
  assert.deepEqual(await w.files(), ['p_own/work/a'])
})

// ---------------------------------------------------------------- the board's side

test('PRE-BOARD-ST the presets of deleted Projects are counted, then deleted with everything in their folders, and a repeat does nothing', async (t) => {
  const w = await world(t)
  const [near, own, side] = [await w.project('p_near'), await w.project('p_own'), await w.project('p_side')]
  await near.save('general')
  await own.save('a')
  await own.save('a', { for: 'projects' })
  await side.save('c')
  await w.place('p_own', 'work', 'broken', 'no front matter')
  const { count, removeProjects } = w.presets.member
  assert.equal(count(['p_near', 'p_own', 'p_none']), 3)
  assert.equal(count([]), 0)
  for (let time = 0; time < 2; time++) {
    await removeProjects(['p_near', 'p_own', 'p_none'])
    assert.equal(count(['p_near', 'p_own', 'p_none']), 0)
    assert.deepEqual(await w.files(), ['p_side/work/c'])
  }
  assert.equal((await side.found('c')).length, 1)
  assert.deepEqual(w.warnings, [])
})
