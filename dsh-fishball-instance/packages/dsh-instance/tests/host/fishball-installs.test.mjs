/**
 * Install to Fishball, the host's part (src/host/fishball-installs.js header; README "Plugins for Fishball"),
 * through its routes: the main DSH's plugin manager is only read, Fishball's own does the work, over a real
 * loopback server standing for the child (installs-world.mjs, which also checks that no answer names an admission
 * or a cookie). Bundle records, inspections and results have the shapes of DSH's dsh-plugin-manager types.
 *
 * | Case | Technique | Input | Expected |
 * |---|---|---|---|
 * | INSTALL-LOOK-DT ×16 | DT: whose the plugin is × how the main DSH has it × what Fishball has × whether it runs | the table below | the offer, and Fishball asked only when it matters |
 * | INSTALL-CHECK-EP ×4 | EP over the kind of spec | registry, configured registry, folder, git, a registry configured for the last two too | what an install would take, and from where |
 * | INSTALL-CHECK-EP refused ×7 | EP over the refusal | DSH's problems, not running, there already, shipped, unknown, DSH throws | its code and DSH's words |
 * | INSTALL-DT ×10 | DT over DSH's result | applied, restart-required, failed ×5, cancelled, thrown, no plugin manager | restart, or the code with the reason |
 * | INSTALL-EP spec | EP | main's source is an alias | that spec and the request id, nothing of the browser's |
 * | INSTALL-EP shipped ×2 | EP over the result | a plugin DSH ships | turned on, not installed |
 * | INSTALL-EP refused ×3 | EP | there already, not running, unknown | no install |
 * | INSTALL-REASON-BVA | BVA on 1500 characters | 1499, 1500, 1501 | whole, whole, the end of it |
 * | INSTALL-NET-EP ×4 | EP over a lost child | dropped mid-install, no JSON, no login, gone | no-answer ×2, not-ready, no-answer |
 * | INSTALL-CANCEL-EP ×4 | EP over DSH's answer | cancelled, too-late, not-running; Fishball stopped | the outcome; not-ready |
 * | INSTALL-AUTH-EP | EP | check, install and cancel | each call with its own admission's cookies and the child's origin |
 * | INSTALL-ROUTE-EP ×4 | EP over the body, per route | missing, empty, extra, no text, no object | 400 invalid-request, nothing asked |
 * | INSTALL-ROUTE-EP row, admission | EP | the host row; the real locator | the row serves the four routes; the admission is one it grants |
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { show } from '@dsh-instance/test-helpers/json'
import { HOSTNAME, INSTALLS, K3, ROUTE } from './constants.mjs'
import { DROPPED, NOT_JSON, installsWorld, threw } from './installs-world.mjs'
import { rowWorld } from './row-world.mjs'
import { homeOf, hostedWorld, load } from './worlds.mjs'

const PLUGIN = 'fbtest-plugin'
const SPEC = 'fbtest-plugin@^1.2.0'
const REQUEST = 'fbtest-request-1'
const REGISTRY = 'https://registry.fbtest.example/'
const REASON = 'fbtest what pnpm said'
/** A BundleInfo: nothing known of it but its name, unless `over` says so. */
const bundle = (over = {}) => ({ name: PLUGIN, official: false, optional: false, availability: 'missing', installed: false, enabled: false, removable: true, rows: [], overrides: [], ...over })
const installed = bundle({ availability: 'profile', installed: true, enabled: true, source: SPEC })
const shipped = (over) => bundle({ availability: 'installation', removable: false, ...over })
const ok = (value) => ({ status: ROUTE.ok, json: { ok: true, ...value } })
const refused = (code, reason) => ({ status: ROUTE.ok, json: { ok: false, code, ...(reason === undefined ? {} : { reason }) } })
const accepted = (over) => ({ status: 'accepted', kind: 'registry', name: PLUGIN, version: '1.4.2', description: 'fbtest what it does', bundle: true, registry: null, ...over })
const pnpm = (kind, output = REASON) => ({ exitCode: 1, output, truncated: false, logPath: '/fbtest/log', ...(kind ? { kind } : {}) })
const result = (application, over = {}) => ({ changed: application === 'applied', application, stage: 'install', target: SPEC, ...over })
const install = { name: PLUGIN, requestId: REQUEST }

eachSdk((sdk) => {
  const world = (t, options) => installsWorld(t, sdk, options)
  /** A world whose main DSH has the plugin installed, and whose child answers `answers`. */
  const having = (t, answers, over) => world(t, { mine: [installed], answers, ...over })

  // ------------------------------------------------------------------ look
  const { install: offered, use, present } = { install: 'install', use: 'use', present: 'present' }
  for (const [part, options, expected, childAsked, name = PLUGIN] of [
    ...INSTALLS.own.map((own) => ['own ' + own, { mine: [{ ...installed, name: own }] }, { offer: null }, 0, own]),
    ['no manager here', { mine: null }, { offer: null }, 0],
    ['not here', { mine: [] }, { offer: null }, 0],
    ['here without a source', { mine: [bundle()] }, { offer: null }, 0],
    ['part of every DSH', { mine: [shipped()] }, { offer: null }, 0],
    ['installed here', { mine: [installed] }, { offer: offered, ready: true }, 1],
    ['installed here, official', { mine: [{ ...installed, official: true }] }, { offer: offered, ready: true }, 1],
    ['installed here, on there', { mine: [installed], theirs: [installed] }, { offer: present, enabled: true }, 1],
    ['installed here, off there', { mine: [installed], theirs: [{ ...installed, enabled: false }] }, { offer: present, enabled: false }, 1],
    ['installed here, not running', { mine: [installed], running: false }, { offer: offered, ready: false }, 0],
    ['shipped official, off there', { mine: [shipped({ official: true })], theirs: [shipped({ official: true })] }, { offer: use, ready: true }, 1],
    ['shipped optional, off there', { mine: [shipped({ optional: true })], theirs: [shipped({ optional: true })] }, { offer: use, ready: true }, 1],
    ['shipped optional, on there', { mine: [shipped({ optional: true })], theirs: [shipped({ optional: true, enabled: true })] }, { offer: present, enabled: true }, 1],
    ['shipped, not running', { mine: [shipped({ official: true })], running: false }, { offer: use, ready: false }, 0],
  ]) {
    caseTest(sdk, 'INSTALL-LOOK-DT', part, `${part} → ${show(expected)}`, async (t) => {
      const w = await world(t, options)
      assert.deepEqual(await w.ask('look', { name }), ok(expected))
      assert.deepEqual(w.callsOf('listBundles'), childAsked ? [{ options: { names: [name] } }] : [])
      assert.equal(w.calls.length, childAsked)
    })
  }

  // ------------------------------------------------------------------ check
  const seen = { name: PLUGIN, version: '1.4.2', description: 'fbtest what it does' }
  for (const [part, spec, inspection, expected] of [
    ['registry', SPEC, accepted(), { ...seen, source: SPEC, folder: false }],
    ['configured registry', SPEC, accepted({ registry: REGISTRY }), { ...seen, source: REGISTRY, folder: false }],
    ['folder', 'link:/fbtest/folder', accepted({ kind: 'path', registry: REGISTRY }), { ...seen, source: 'link:/fbtest/folder', folder: true }],
    ['git', 'git+https://git.fbtest.example/p.git', { status: 'accepted', kind: 'git', bundle: null, registry: REGISTRY, host: 'git.fbtest.example' }, { name: PLUGIN, source: 'git.fbtest.example', folder: false }],
  ]) {
    caseTest(sdk, 'INSTALL-CHECK-EP', part, `a ${part} spec: Fishball inspects the main DSH's spec → ${show(expected)}, and nothing is installed`, async (t) => {
      const w = await having(t, { inspect: inspection }, { mine: [{ ...installed, source: spec }] })
      assert.deepEqual(await w.ask('check', { name: PLUGIN }), ok(expected))
      assert.deepEqual(w.calls.map(({ method, args }) => [method, args]).slice(1), [['inspect', { spec }]])
    })
  }
  for (const [part, options, expected] of [
    ['not-found', { answers: { inspect: { status: 'refused', problem: 'not-found', reason: REASON } } }, refused('not-found', REASON)],
    ['network', { answers: { inspect: { status: 'refused', problem: 'network', reason: REASON } } }, refused('network', REASON)],
    ['DSH throws', { answers: { inspect: threw('fbtest-code', REASON) } }, refused('fbtest-code', REASON)],
    ['there already', { theirs: [installed] }, refused(INSTALLS.code.alreadyInstalled)],
    ['not running', { running: false }, refused(K3.refusal.notReady)],
    ['shipped', { mine: [shipped({ official: true })] }, refused(INSTALLS.code.notInstallable)],
    ['not here', { mine: [] }, refused(INSTALLS.code.notInstallable)],
  ]) {
    caseTest(sdk, 'INSTALL-CHECK-EP', 'refused, ' + part, `${part} → ${show(expected.json)}`, async (t) => {
      const w = await having(t, {}, options)
      assert.deepEqual(await w.ask('check', { name: PLUGIN }), expected)
    })
  }

  // ------------------------------------------------------------------ install
  for (const [part, answer, expected] of [
    ['applied', result('applied'), ok({ restart: false })],
    ['restart-required', result('restart-required', { restartReason: 'no-hmr' }), ok({ restart: true })],
    ['failed, build-blocked', result('failed', { packageResult: pnpm('build-blocked'), pendingBuilds: ['fbtest'] }), refused('build-blocked', REASON)],
    ['failed, a kind and a code', result('failed', { packageResult: pnpm('network'), error: { code: 'operation-error' } }), refused('network', REASON)],
    ['failed after pnpm succeeded', result('failed', { packageResult: pnpm(undefined, 'Done in 2s'), error: { code: 'operation-error', diagnostic: REASON } }), refused('operation-error', REASON)],
    ['failed, a code alone', result('failed', { error: { code: 'incompatible-version' } }), refused('incompatible-version')],
    ['failed, neither', result('failed'), refused(K3.refusal.failed)],
    ['cancelled', result('cancelled', { packageResult: pnpm('unknown') }), refused(INSTALLS.code.cancelled, REASON)],
    ['DSH throws', threw('fbtest-code', REASON), refused('fbtest-code', REASON)],
    ['DSH throws with no code', threw(undefined, REASON), refused(K3.refusal.failed, REASON)],
  ]) {
    caseTest(sdk, 'INSTALL-DT', part, `DSH answers ${part} → ${show(expected.json)}`, async (t) => {
      const w = await having(t, { installBundle: answer })
      assert.deepEqual(await w.ask('install', install), expected)
      assert.equal(w.callsOf('installBundle').length, 1)
    })
  }
  caseTest(sdk, 'INSTALL-EP', 'spec', "the spec installed is the main DSH's source, an alias here, with the page's request id; a spec in the body is refused and asks nothing", async (t) => {
    const source = PLUGIN + '@npm:fbtest-real@2.0.0'
    const w = await having(t, { installBundle: result('applied') }, { mine: [{ ...installed, source }] })
    assert.equal((await w.ask('install', { ...install, spec: 'fbtest-evil' })).status, ROUTE.badRequest)
    assert.deepEqual([w.calls, w.asked], [[], []])
    assert.deepEqual(await w.ask('install', install), ok({ restart: false }))
    assert.deepEqual(w.callsOf('installBundle'), [{ spec: source, options: { requestId: REQUEST } }])
    assert.deepEqual(w.asked, [['listBundles', { names: [PLUGIN] }]])
  })
  for (const [application, restart] of [['applied', false], ['restart-required', true]]) {
    caseTest(sdk, 'INSTALL-EP', 'shipped ' + application, `a plugin DSH ships is turned on in Fishball and nothing is installed; ${application} → restart ${restart}`, async (t) => {
      const w = await having(t, { setBundleEnabled: result(application, { stage: 'enable' }) }, { mine: [shipped({ official: true })] })
      assert.deepEqual(await w.ask('install', install), ok({ restart }))
      assert.deepEqual(w.callsOf('setBundleEnabled'), [{ name: PLUGIN, enabled: true }])
      assert.deepEqual(w.callsOf('installBundle'), [])
    })
  }
  for (const [part, options, code] of [
    ['there already', { theirs: [{ ...installed, enabled: false }] }, INSTALLS.code.alreadyInstalled],
    ['not running', { running: false }, K3.refusal.notReady],
    ['not here', { mine: [] }, INSTALLS.code.notInstallable],
  ]) {
    caseTest(sdk, 'INSTALL-EP', 'refused, ' + part, `${part} → ${code}, and no install`, async (t) => {
      const w = await having(t, { installBundle: result('applied') }, options)
      assert.deepEqual(await w.ask('install', install), refused(code))
      assert.deepEqual(w.callsOf('installBundle'), [])
    })
  }
  caseTest(sdk, 'INSTALL-REASON-BVA', INSTALLS.reasonChars, `of what pnpm printed the answer carries the last ${INSTALLS.reasonChars} characters`, async (t) => {
    let output
    const w = await having(t, { installBundle: () => result('failed', { packageResult: pnpm('unknown', output) }) })
    for (const length of [INSTALLS.reasonChars - 1, INSTALLS.reasonChars, INSTALLS.reasonChars + 1]) {
      output = 'S' + 'x'.repeat(length - 2) + 'E'
      assert.equal((await w.ask('install', install)).json.reason, output.slice(-INSTALLS.reasonChars), String(length))
    }
  })

  // ------------------------------------------------------------------ a child that goes away
  for (const [part, options, code] of [
    ['dropped', { answers: { installBundle: DROPPED } }, INSTALLS.code.noAnswer],
    ['not JSON', { answers: { installBundle: NOT_JSON } }, INSTALLS.code.noAnswer],
    ['no login', { login: false }, K3.refusal.notReady],
    ['gone', { gone: true }, INSTALLS.code.noAnswer],
  ]) {
    caseTest(sdk, 'INSTALL-NET-EP', part, `install, ${part} → ${code}`, async (t) => {
      const { gone, ...rest } = options
      const w = await having(t, {}, rest)
      if (gone) await w.stop()
      assert.deepEqual(await w.ask('install', install), refused(code))
    })
  }

  // ------------------------------------------------------------------ cancel
  for (const outcome of ['cancelled', 'too-late', 'not-running']) {
    caseTest(sdk, 'INSTALL-CANCEL-EP', outcome, `DSH's own answer to cancelInstall, ${outcome}, is the outcome`, async (t) => {
      const w = await having(t, { cancelInstall: { status: outcome } })
      assert.deepEqual(await w.ask('cancel', { requestId: REQUEST }), ok({ outcome }))
      assert.deepEqual(w.calls.map(({ method, args }) => [method, args]), [['cancelInstall', { requestId: REQUEST }]])
    })
  }
  caseTest(sdk, 'INSTALL-CANCEL-EP', 'not running', 'cancel while Fishball does not run → not-ready', async (t) => {
    const w = await having(t, {}, { running: false })
    assert.deepEqual(await w.ask('cancel', { requestId: REQUEST }), refused(K3.refusal.notReady))
  })

  // ------------------------------------------------------------------ signed in, once per call
  caseTest(sdk, 'INSTALL-AUTH-EP', 'each call', "every call to the child has an admission of its own, that admission's cookies and the child's own origin; the main DSH's manager is only asked listBundles", async (t) => {
    const w = await having(t, { inspect: accepted(), installBundle: result('applied'), cancelInstall: { status: 'not-running' } })
    for (const [operation, body] of [['check', { name: PLUGIN }], ['install', install], ['cancel', { requestId: REQUEST }]]) assert.equal((await w.ask(operation, body)).json.ok, true, operation)
    assert.deepEqual(w.calls.map(({ method }) => method), ['listBundles', 'inspect', 'listBundles', 'installBundle', 'cancelInstall'])
    for (const { method, signedIn, origin, type, named } of w.calls) assert.deepEqual({ signedIn, origin, type, named }, { signedIn: true, origin: w.origin, type: 'client-request', named: `${INSTALLS.service}/${method}` })
    assert.equal(w.issued.length, w.calls.length)
    assert.deepEqual(w.asked, [['listBundles', { names: [PLUGIN] }], ['listBundles', { names: [PLUGIN] }]])
  })

  // ------------------------------------------------------------------ the routes
  for (const [operation, fields] of Object.entries(INSTALLS.fields)) {
    caseTest(sdk, 'INSTALL-ROUTE-EP', operation, `POST ${INSTALLS[operation]} with a body that is not exactly {${fields.join(', ')}} of text → 400 ${K3.refusal.invalid}, and nobody is asked`, async (t) => {
      const w = await having(t, {})
      const good = Object.fromEntries(fields.map((field) => [field, 'fbtest']))
      const bad = [{}, { ...good, more: 'fbtest' }, ...fields.flatMap((field) => [{ ...good, [field]: '' }, { ...good, [field]: 1 }, { ...good, [field]: undefined, other: 'fbtest' }]), [good], 'null', 'not json']
      for (const body of bad) assert.deepEqual(await w.ask(operation, body), { status: ROUTE.badRequest, json: { ok: false, code: K3.refusal.invalid } }, show(body))
      assert.deepEqual([w.calls, w.asked, w.issued], [[], [], []])
    })
  }
  caseTest(sdk, 'INSTALL-ROUTE-EP', 'row', "the host row serves the four routes, POST only, and reads the main DSH's own plugin manager through them", async (t) => {
    const w = await rowWorld(t, sdk, { home: homeOf(t, 'canonical').home })
    await w.apply()
    const served = w.routes.filter((route) => route.path.startsWith('/api/dsh-instance/plugins/')).map((route) => [route.methods.join(), route.path])
    assert.deepEqual(served.sort(), Object.keys(INSTALLS.fields).map((operation) => ['POST', INSTALLS[operation]]).sort())
    const asked = []
    w.current.services.set(INSTALLS.service, { async listBundles(options) { asked.push(options); return [] } })
    assert.deepEqual((await w.call('POST', INSTALLS.look, { body: { name: PLUGIN } })).json, { ok: true, offer: null })
    assert.deepEqual(asked, [{ names: [PLUGIN] }])
  })
  caseTest(sdk, 'INSTALL-ROUTE-EP', 'admission', 'the admission the calls use is one the locator grants, on the address the child listens on', async (t) => {
    const { installAdmission } = await load(sdk, 'installs')
    const w = await hostedWorld(t, sdk)
    assert.equal(new URL((await w.locator.admit(installAdmission)).url).hostname, HOSTNAME.ipv4)
  })
})
