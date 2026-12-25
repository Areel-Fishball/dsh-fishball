/**
 * The first-run guide's folder route (R8), from the requirement alone: POST /api/fishball/plugins/folder on DSH's authenticated
 * `connection.fetch` packs the folder the owner typed and answers what DSH's plugin manager is to install. Core's route over core's own
 * request module and the stand-ins of plugin-install (./plugin-install/installs-world.mjs); a real packer: plugin-install-system.
 * Techniques: EP (bodies, folders), DT (what the chat's one request is doing × a folder), ST (packed copies between lending and installing).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { deferred } from 'fishball-test-helpers/wait'
import { LABEL, NPM, bundle, pluginFolder, world } from './plugin-install/installs-world.mjs'

const { registerPluginRoutes } = await importBound(path.resolve(import.meta.dirname, '../src/plugins/routes.js'))
const ROUTE = '/api/fishball/plugins/folder'
const STATUS = Object.freeze({ ok: 200, malformed: 400, refused: 409 })
const FOLDER = Object.freeze({ name: 'fbtest-folder', version: '2.0.0' })
const OLD = 'fbtest-old'
const show = (value) => JSON.stringify(value)

/** The route on a stand-in of DSH's `connection.fetch`; `post(body)` answers `{status, json}`, a string body goes as it is. */
function served(t, options) {
  const w = world(t, options)
  const routes = []
  const withdraw = registerPluginRoutes({ connection: { fetch: { register(route) { routes.push(route); return async () => { routes.splice(routes.indexOf(route), 1) } } } } }, w.installs)
  const post = async (body) => {
    const [route] = routes
    const answer = await route.fetch(new Request('http://fbtest.example' + route.path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : show(body) }))
    return { status: answer.status, json: await answer.json() }
  }
  return { w, routes, post, withdraw }
}
/** The packed copy an answer names, as the packer knows it. */
const copyOf = ({ json }) => json.spec.replace(/^file:/, '')

test('PLG-ROUTE-EP-01 one route, POST only, on DSH\'s connection.fetch; withdrawn again', async (t) => {
  const { routes, withdraw } = served(t)
  assert.deepEqual(routes.map(({ path: at, methods }) => [at, methods]), [[ROUTE, ['POST']]])
  await withdraw()
  assert.deepEqual(routes, [])
})

test('PLG-ROUTE-EP-02 a plugin\'s folder answers 200 with its name, version and the packed file; nothing is installed, asked or told', async (t) => {
  for (const [part, spelled] of [['as it is', (folder) => folder], ['with blanks around it', (folder) => `  ${folder}\n`]]) {
    await t.test('PLG-ROUTE-EP-02 ' + part, async (t) => {
      const { w, post } = served(t)
      const folder = pluginFolder(t)
      const answer = await post({ folder: spelled(folder) })
      assert.equal(answer.status, STATUS.ok)
      assert.deepEqual({ ...answer.json, spec: undefined }, { ok: true, ...FOLDER, spec: undefined })
      assert.match(answer.json.spec, /^file:\/.*\.tgz$/)
      assert.deepEqual([w.callsOf('pack')[0].args[0], w.packed.has(copyOf(answer))], [folder, true])
      assert.deepEqual([w.callsOf('install'), w.cards(), w.events, w.kept], [[], [], [], undefined])
    })
  }
})

test('PLG-ROUTE-EP-03 a body without a folder as text is malformed: 400, and nothing is packed', async (t) => {
  const { w, post } = served(t)
  for (const body of ['', '{', 'null', '[]', '"/fbtest"', {}, { folder: null }, { folder: 7 }, { folder: ['/fbtest'] }, { path: '/fbtest' }]) {
    const answer = await post(body)
    assert.deepEqual([answer.status, answer.json.ok, typeof answer.json.code], [STATUS.malformed, false, 'string'], show(body))
  }
  assert.deepEqual(w.calls, [])
})

test('PLG-ROUTE-DT-04 a folder that cannot be installed is refused: 409 with a code and no text of the device', async (t) => {
  const rows = [
    ['a relative path', () => 'fbtest-folder'], ['a home path', () => '~/fbtest-folder'], ['no path', () => ''], ['a folder that is not there', () => '/fbtest-nowhere/at/all'],
    ['no package.json', (t) => pluginFolder(t, {}, null)], ['no DSH plugin', (t) => pluginFolder(t, { dsh: undefined })], ['a part of Fishball', (t) => pluginFolder(t, { name: 'fishball-core' })],
  ]
  for (const [part, folder] of rows) {
    await t.test('PLG-ROUTE-DT-04 ' + part, async (t) => {
      const { w, post } = served(t)
      const { status, json } = await post({ folder: folder(t) })
      assert.equal(status, STATUS.refused)
      assert.deepEqual(Object.keys(json).sort(), ['code', 'ok'])
      assert.equal(json.ok, false)
      assert.match(json.code, /^[a-z]+(-[a-z]+)*$/)
      assert.equal(w.callsOf('pack').length, 0)
    })
  }
  await t.test('PLG-ROUTE-DT-04 no plugin manager', async (t) => {
    const { w, post } = served(t)
    w.pluginManager = false
    assert.equal((await post({ folder: pluginFolder(t) })).status, STATUS.refused)
  })
})

test('PLG-ROUTE-DT-05 what the chat\'s request is doing: only a running installation or removal refuses the folder as busy; a waiting card stays', async (t) => {
  const EN = LABEL.en
  const held = (w, name) => { const gate = deferred(); w.next[name] = () => gate.promise; return gate }
  const rows = [
    ['a card waits', async (w) => { await w.installs.install({ package: NPM.plain }); return undefined }, STATUS.ok],
    ['an installation runs', async (w) => { await w.installs.install({ package: NPM.plain }); const gate = held(w, 'install'); await w.answer(EN.install); return gate }, STATUS.refused],
    ['a removal runs', async (w) => { await w.installs.remove({ package: OLD }); const gate = held(w, 'remove'); await w.answer(EN.remove); return gate }, STATUS.refused],
  ]
  for (const [part, prepare, status] of rows) {
    await t.test('PLG-ROUTE-DT-05 ' + part, async (t) => {
      const { w, post } = served(t, { bundles: [bundle(OLD)] })
      const gate = await prepare(w)
      const before = structuredClone(w.kept)
      const answer = await post({ folder: pluginFolder(t) })
      assert.equal(answer.status, status, show(answer))
      if (status === STATUS.refused) assert.deepEqual(answer.json, { ok: false, code: 'busy' })
      assert.deepEqual(w.kept, before, 'the chat\'s request is as it was')
      if (gate === undefined) return
      gate.resolve({ changed: true, application: 'applied' })
      await w.hears()
      assert.equal((await post({ folder: pluginFolder(t) })).status, STATUS.ok, 'after it ended')
    })
  }
})

test('PLG-ROUTE-ST-06 a packed copy stays until the guide has installed it, whatever the chat asks for meanwhile; once DSH lists it, it stays as long as it is installed', async (t) => {
  const { w, post } = served(t)
  const lent = copyOf(await post({ folder: pluginFolder(t) }))
  await w.installs.install({ package: NPM.plain })
  assert.ok(w.packed.has(lent), 'swept by a new request')
  await w.answer(LABEL.en.dont)
  await w.hears()
  assert.ok(w.packed.has(lent), 'swept when that request ended')
  await w.installs.install({ folder: pluginFolder(t, { name: 'fbtest-chat-folder' }) })
  assert.ok(w.packed.has(lent), 'swept by the chat\'s own folder')
  w.bundles.push(bundle(FOLDER.name, FOLDER.version, { source: 'file:' + lent }))
  await post({ folder: pluginFolder(t, { name: 'fbtest-later' }) })
  assert.ok(w.packed.has(lent), 'swept while it is installed')
})
