/**
 * R7: the plugins step. Techniques: EP (what is typed; how DSH ends), DT (pending builds × the owner's answer; stale approvals),
 * ST (a row: nothing → doing → build / done / restart / bad → again), error guessing (two presses, two rows, another plugin's builds).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { recommendedList } from 'fishball-shared/recommended'
import { deferred, settle } from 'fishball-test-helpers/wait'
import { RECOMMENDATION_TEST_DATA } from '../recommended/data.mjs'
import { PLUGIN, TARGET } from './constants.mjs'
import { failed, guideWorld, managerStandIn, scriptsWait } from './world.mjs'
import { assertWords } from './words.mjs'

const MEMORY = RECOMMENDATION_TEST_DATA.contract.entryIds.memory
const [ONE] = MEMORY
const TWO = 'fbtest-second'
function twoRows() {
  const recommended = recommendedList()
  const { plugins } = recommended.categories.find(({ category }) => category === PLUGIN.category)
  plugins.push({ ...plugins[0], spec: TWO, packageName: TWO })
  return { recommended, bundles: [{ name: TWO, installed: true }] }
}
const BUILD = Object.freeze({ a: 'fbtest-build-a', b: 'fbtest-build-b', c: 'fbtest-build-c' })
const FOLDER = '/fbtest/plugin'
/** The step with its list read. */
async function step(t, options) {
  const w = guideWorld(t)
  const plugins = managerStandIn(w, options)
  await plugins.load()
  w.sent.length = 0
  return { w, plugins, state: (name) => plugins.row(name)?.state }
}
const show = (value) => JSON.stringify(value)
const specs = (w) => w.calls('installBundle').map(([spec]) => spec)
const approvals = (w) => w.calls('installBundle').map(([, options]) => options.approvedBuilds)
const saysWhy = (plugins, name) => { const { why } = plugins.row(name); assertWords((t) => t.plugins.why[why], 'why ' + why); return why }

export function registerPluginCases() {
  caseTest('GUIDE-PLUG-EP-01', 'the list', 'the step lists the memory plugins of the recommended list and no other; an installed one reads as done', async (t) => {
    const { plugins } = await step(t, { bundles: [{ name: ONE, installed: true }, { name: 'fbtest-other', installed: true }] })
    assert.deepEqual(plugins.get().items.map(({ name }) => name), MEMORY)
    assert.deepEqual(plugins.get().items.filter(({ state }) => state === 'done').map(({ name }) => name), [ONE])
    assert.equal(plugins.get().unread, false)
  })
  caseTest('GUIDE-PLUG-EP-01', 'unread', 'the list cannot be read → it says so, and a typed package still installs', async (t) => {
    const { plugins, state } = await step(t, { recommended: null })
    assert.deepEqual([plugins.get().unread, plugins.get().items.length], [true, 0])
    plugins.add('fbtest-plugin')
    await settle()
    assert.equal(state('fbtest-plugin'), 'done')
  })

  for (const spec of [ONE, 'fbtest-plugin', '@fbtest/plugin', 'fbtest-plugin@1.2.3', 'github:fbtest/plugin', 'https://fbtest.example/a.tgz']) {
    caseTest('GUIDE-PLUG-DT-02', spec, `${spec} is inspected first, then installed as it is; core's folder route is not asked`, async (t) => {
      const { w, plugins, state } = await step(t)
      plugins.add(spec)
      await settle()
      assert.deepEqual(w.sent.map(({ call, path }) => call ?? path), ['inspect', 'installBundle'])
      assert.deepEqual([w.calls('inspect')[0][0], specs(w)], [spec, [spec]])
      assert.equal(state(spec), 'done')
      assert.deepEqual(w.installed, [spec])
    })
  }
  for (const folder of ['/fbtest/plugin', '~/fbtest/plugin', 'C:\\fbtest\\plugin', 'd:/fbtest/plugin', '\\\\fbtest-host\\share\\plugin']) {
    caseTest('GUIDE-PLUG-DT-02', folder, `the folder ${folder} goes through core's folder route, and what that answers is installed`, async (t) => {
      const { w, plugins, state } = await step(t)
      plugins.add(`  ${folder} `)
      await settle()
      assert.deepEqual(w.posts(PLUGIN.route.folder), [{ folder }])
      assert.deepEqual(specs(w), [PLUGIN.spec(folder)])
      assert.equal(state(folder), 'done')
    })
  }
  caseTest('GUIDE-PLUG-EP-03', 'blank', 'nothing typed installs nothing and adds no row', async (t) => {
    const { w, plugins } = await step(t)
    for (const text of ['', '  ']) plugins.add(text)
    await settle()
    assert.deepEqual([w.sent, plugins.get().items.length], [[], MEMORY.length])
  })
  caseTest('GUIDE-PLUG-EP-03', 'installed already', 'DSH says at the inspection that the package is installed → done, and nothing is installed', async (t) => {
    const { w, plugins, state } = await step(t)
    w.next.inspect.push({ status: 'refused', problem: 'already-installed', reason: 'fbtest' })
    await plugins.install(ONE)
    assert.deepEqual([state(ONE), specs(w)], ['done', []])
  })

  for (const [part, name, spec] of [['a package', ONE, ONE], ['a folder', FOLDER, PLUGIN.spec(FOLDER)]]) {
    caseTest('GUIDE-PLUG-DT-04', part + ', allowed', part + ' waits with the scripts it wants to run; Allow installs the same with exactly those', async (t) => {
      const { w, plugins, state } = await step(t)
      w.next.install.push(scriptsWait([BUILD.a, BUILD.b]))
      plugins.add(name)
      await settle()
      assert.equal(state(name), 'build')
      assert.deepEqual(plugins.row(name).builds, [BUILD.a, BUILD.b])
      assert.deepEqual(w.installed, [])
      plugins.allow(name)
      await settle()
      assert.deepEqual(specs(w), [spec, spec])
      assert.deepEqual(approvals(w), [undefined, [BUILD.a, BUILD.b]])
      assert.equal(state(name), 'done')
    })
  }
  caseTest('GUIDE-PLUG-DT-04', 'refused', 'refusing the scripts of a listed plugin puts its row back and installs nothing; installing it again asks again', async (t) => {
    const { w, plugins, state } = await step(t)
    w.next.install.push(scriptsWait([BUILD.a]), scriptsWait([BUILD.a]))
    await plugins.install(ONE)
    plugins.refuse(ONE)
    await settle()
    assert.deepEqual([state(ONE), specs(w).length, w.installed], [undefined, 1, []])
    await plugins.install(ONE)
    assert.deepEqual([state(ONE), approvals(w)], ['build', [undefined, undefined]])
  })
  caseTest('GUIDE-PLUG-DT-04', 'refused, typed', 'refusing the scripts of a typed plugin takes its row away; the listed ones stay', async (t) => {
    const { w, plugins } = await step(t)
    w.next.install.push(scriptsWait([BUILD.a]))
    plugins.add('fbtest-plugin')
    await settle()
    plugins.refuse('fbtest-plugin')
    assert.deepEqual(plugins.get().items.map(({ name }) => name), MEMORY)
    assert.equal(specs(w).length, 1)
  })

  const STALE = failed('stale-approval')
  for (const [part, asked, state, sent] of [
    ['the same scripts', scriptsWait([BUILD.a, BUILD.b]), 'done', [undefined, [BUILD.a, BUILD.b], undefined, [BUILD.a, BUILD.b]]],
    ['a script the owner has not agreed to', scriptsWait([BUILD.a, BUILD.c]), 'build', [undefined, [BUILD.a, BUILD.b], undefined]],
    ['no scripts any more', undefined, 'done', [undefined, [BUILD.a, BUILD.b], undefined]],
  ]) {
    caseTest('GUIDE-PLUG-DT-05', part, `the approval is stale and DSH, asked anew, wants ${part} → ${state}; no script is approved that the owner did not agree to`, async (t) => {
      const { w, plugins, state: stateOf } = await step(t)
      w.next.install.push(scriptsWait([BUILD.a, BUILD.b]), STALE, ...(asked === undefined ? [] : [asked]))
      await plugins.install(ONE)
      plugins.allow(ONE)
      await settle()
      assert.equal(stateOf(ONE), state)
      assert.deepEqual(approvals(w), sent)
      if (state === 'build') assert.deepEqual(plugins.row(ONE).builds, asked.pendingBuilds)
    })
  }

  caseTest('GUIDE-PLUG-ST-06', 'restart', 'DSH installed it and it starts after a restart → a state of its own, neither done nor failed', async (t) => {
    const { w, plugins, state } = await step(t)
    w.next.install.push({ changed: true, application: 'restart-required', restartReason: 'no-hmr', stage: 'enable', target: ONE, bundle: ONE })
    await plugins.install(ONE)
    assert.equal(state(ONE), 'restart')
  })

  /** The ends of a try that did not work: `prepare` makes the next one end so. */
  const ENDS = [
    ...PLUGIN.problems.map((problem) => ['inspection ' + problem, ONE, (next) => next.inspect.push({ status: 'refused', problem, reason: 'fbtest' })]),
    ['inspection lost', ONE, (next) => next.inspect.push(() => { throw new Error('fbtest offline') })],
    ...PLUGIN.errors.map((code) => ['install ' + code, ONE, (next) => next.install.push(failed(code))]),
    ...PLUGIN.kinds.map((kind) => ['pnpm ' + kind, ONE, (next) => next.install.push(failed('operation-error', { packageResult: { exitCode: 1, output: 'fbtest', kind, truncated: false, logPath: '/fbtest.log' } }))]),
    ['install cancelled', ONE, (next) => next.install.push({ ...failed('operation-error'), application: 'cancelled' })],
    ['install refused', ONE, (next) => next.install.push(() => null)],
    ['install lost', ONE, (next) => next.install.push(() => { throw new Error('fbtest offline') })],
    ...PLUGIN.folderCodes.map((code) => ['folder ' + code, FOLDER, (next) => next.folder.push({ status: TARGET.http.conflict, json: { ok: false, code } })]),
    ['folder route lost', FOLDER, (next) => next.folder.push({ status: 0 })],
  ]
  /** Reasons the owner acts on differently: each has to be told apart. */
  const WHY = Object.freeze({
    'inspection network': 'network', 'pnpm network': 'network', 'pnpm timeout': 'network', 'inspection not-found': 'not-found', 'pnpm no-matching-version': 'not-found', 'inspection not-a-bundle': 'not-bundle', 'install not-bundle': 'not-bundle',
    'install incompatible-version': 'incompatible', 'install unsupported-platform': 'incompatible', 'folder folder-unusable': 'folder', 'folder not-a-plugin': 'folder', 'folder busy': 'busy',
  })
  for (const [part, name, prepare] of ENDS) {
    caseTest('GUIDE-PLUG-DT-07', part, `${part} → the row says why in words, the other rows stay as they were, and another try installs it`, async (t) => {
      const { w, plugins, state } = await step(t, twoRows())
      prepare(w.next)
      plugins.add(name)
      await settle()
      assert.equal(state(name), 'bad')
      const why = saysWhy(plugins, name)
      if (WHY[part] !== undefined) assert.equal(why, WHY[part])
      assert.deepEqual(plugins.get().items.filter((item) => item.name !== name).map((item) => [item.name, item.state]), [...MEMORY, TWO].filter((other) => other !== name).map((other) => [other, other === TWO ? 'done' : undefined]))
      assert.deepEqual(w.installed, [])
      await plugins.install(name)
      assert.equal(state(name), 'done')
    })
  }
  caseTest('GUIDE-PLUG-EG-08', 'another plugin\'s scripts', 'DSH names in every failed run each script of the profile nobody decided on, also another plugin\'s: a network failure stays a failure and asks for no scripts', async (t) => {
    const { w, plugins, state } = await step(t)
    w.next.install.push(failed('operation-error', { pendingBuilds: [BUILD.c], packageResult: { exitCode: 1, output: 'connect ETIMEDOUT fbtest', kind: 'network', truncated: false, logPath: '/fbtest.log' } }))
    await plugins.install(ONE)
    assert.deepEqual([state(ONE), plugins.row(ONE).why], ['bad', 'network'])
  })

  for (const [part, held] of [['inspected', 'inspect'], ['installed', 'install']]) {
    caseTest('GUIDE-PLUG-ST-09', part, `a row that is just being ${part} takes no second install, from its button or typed again`, async (t) => {
      const { w, plugins, state } = await step(t)
      const gate = deferred()
      w.next[held].push(() => gate.promise)
      const first = plugins.install(ONE)
      await settle()
      assert.equal(state(ONE), 'doing')
      await plugins.install(ONE)
      plugins.add(ONE)
      await settle()
      gate.resolve(held === 'inspect' ? { status: 'accepted', kind: 'registry', name: ONE, bundle: true, registry: null } : { changed: true, application: 'applied', stage: 'enable', target: ONE })
      await first
      assert.deepEqual([w.calls('inspect').length, specs(w), state(ONE), plugins.get().items.length], [1, [ONE], 'done', MEMORY.length])
    })
  }
  caseTest('GUIDE-PLUG-ST-09', 'allowed twice', 'Allow pressed twice installs once', async (t) => {
    const { w, plugins } = await step(t)
    w.next.install.push(scriptsWait([BUILD.a]))
    await plugins.install(ONE)
    plugins.allow(ONE)
    plugins.allow(ONE)
    await settle()
    assert.deepEqual(approvals(w), [undefined, [BUILD.a]])
  })
  caseTest('GUIDE-PLUG-ST-10', 'opened again', 'the step opened again keeps what its rows say and the typed ones', async (t) => {
    const { w, plugins, state } = await step(t)
    w.next.install.push(scriptsWait([BUILD.a]))
    await plugins.install(ONE)
    plugins.add('fbtest-plugin')
    await settle()
    await plugins.load()
    assert.deepEqual([state(ONE), state('fbtest-plugin'), plugins.get().items.length], ['build', 'done', MEMORY.length + 1], show(plugins.get()))
  })
}
