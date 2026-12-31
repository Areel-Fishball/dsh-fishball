/**
 * The host half's routes (src/host/routes.js) over the real row in the SDK's own loader (../draw/world.mjs): admit's
 * closed body and its page name, the refusals, and the two state changes. DSH's owner-only fence is not modelled.
 * Techniques: EP and BVA over the page's Host (R-UI-02: exactly three names) and over the body, EP of a failing locator.
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import * as INSTANCE from '../../../src/native-runtime/constants.js'
import * as OWN from '../../src/host/constants.js'
import { ADMIT, CALL, CHILD, FIXTURE, HTTP, LOOPBACK, PAGE_HOST, REMOTE, ROUTE, TOOL } from '../draw/constants.mjs'
import { hostWorld } from '../draw/world.mjs'

const BODY = Object.freeze({ view: 'chat', lang: 'en' })
const admit = (w, body = BODY, host = PAGE_HOST.loopback) => w.request('POST', ROUTE.admit, body, host)
const answered = ({ status, json }) => [status, json]

eachSdk((sdk) => {
  caseTest(sdk, 'U-SHELL', 'K3', 'the restated service name, apiVersion, page names, views, languages and refusals are the locator\'s own', () => {
    assert.deepEqual([OWN.SERVICE.child, OWN.SERVICE.apiVersion], [INSTANCE.LOCATOR.service, INSTANCE.LOCATOR.apiVersion])
    assert.deepEqual([...OWN.LOOPBACK.hostnames].sort(), [...INSTANCE.LOOPBACK.all].sort())
    assert.deepEqual([...LOOPBACK].sort(), [...INSTANCE.LOOPBACK.all].sort())
    assert.deepEqual([[...OWN.ADMIT.views], [...OWN.ADMIT.langs]], [[...INSTANCE.LOOPBACK.views], [...INSTANCE.LOOPBACK.langs]])
    assert.deepEqual(Object.values(OWN.ADMIT.code).sort(), [INSTANCE.REFUSAL.hostnameRefused, INSTANCE.REFUSAL.notReady].sort())
    assert.equal(OWN.UI_CODE.unsupported, INSTANCE.REFUSAL.unsupported)
  })
  for (const host of [...LOOPBACK, 'LOCALHOST']) {
    caseTest(sdk, 'UIM-EP-02', host, `POST child/admit under ${host} → {ok, url, generation} at that name; the locator got it lower-cased`, async (t) => {
      const w = await hostWorld(t, sdk)
      const answer = await admit(w, BODY, host)
      const [admission] = w.child.admissions
      assert.deepEqual(answered(answer), [HTTP.ok, { ok: true, url: admission.url, generation: FIXTURE.launch + 1 }])
      assert.deepEqual([admission.view, admission.lang, admission.hostname], ['chat', 'en', host.toLowerCase()])
    })
  }
  for (const host of [PAGE_HOST.tunnel, REMOTE.edgeHost, 'localhost.example']) {
    caseTest(sdk, 'UIM-EP-02', host, `POST child/admit under ${host} → 409 hostname-refused; the locator is not asked`, async (t) => {
      const w = await hostWorld(t, sdk)
      assert.deepEqual(answered(await admit(w, BODY, host)), [409, { ok: false, code: ADMIT.refused.hostname }])
      assert.deepEqual(w.child.admissions, [])
    })
  }
  caseTest(sdk, 'U-SHELL', 'routes', 'POST child/admit with any other body → 400 invalid-request; no ticket', async (t) => {
    const w = await hostWorld(t, sdk)
    assert.equal((await w.request('POST', ROUTE.admit)).status, 400, 'no body')
    for (const body of [null, [], 'chat', {}, { view: 'chat' }, { lang: 'en' }, { ...BODY, hostname: '127.0.0.1' }, { view: 'other', lang: 'en' }, { view: 'chat', lang: 'fr' }, { ...BODY, view: 'x'.repeat(20_000) }]) {
      assert.deepEqual(answered(await admit(w, body)), [400, { ok: false, code: 'invalid-request' }], JSON.stringify(body).slice(0, 80))
    }
    assert.deepEqual(w.child.admissions, [])
  })
  caseTest(sdk, 'UIM-UC-01', 'E1', 'a child that is down → 409 not-ready; a locator that fails another way → 502 operation-failed without its message', async (t) => {
    const w = await hostWorld(t, sdk, { child: { status: CHILD.notReady[0] } })
    assert.deepEqual(answered(await admit(w)), [409, { ok: false, code: ADMIT.refused.notReady }])
    w.child.service.admit = async () => { throw new Error('http://127.0.0.1:1/secret') }
    assert.deepEqual(answered(await admit(w)), [502, { ok: false, code: 'operation-failed' }])
    w.child.service.admit = async () => ({})
    assert.deepEqual(answered(await admit(w)), [502, { ok: false, code: 'operation-failed' }])
    w.child.service.status = () => { throw new Error('http://127.0.0.1:1/secret') }
    assert.deepEqual(answered(await w.request('GET', ROUTE.status)), [502, { ok: false, code: 'operation-failed' }])
  })
  caseTest(sdk, 'UIB-ST-02', 'routes', 'dismiss ends the notice and opened the light too; each answers the new snapshot', async (t) => {
    const w = await hostWorld(t, sdk)
    w.call(TOOL.signal, { important: true })
    w.call(TOOL.notify, { message: FIXTURE.message })
    for (const [route, light] of [[ROUTE.dismiss, true], [ROUTE.opened, false]]) {
      const { status, json } = await w.request('POST', route, {})
      assert.deepEqual([status, json.ok, json.state.notice, json.state.light.on], [HTTP.ok, true, null, light])
      assert.deepEqual(json.state, await w.snapshot())
    }
    assert.deepEqual(w.send(TOOL.state), { ok: true, data: { count: 0, important: false } })
  })
  caseTest(sdk, 'UIB-ST-04', 'identity', 'a drawing row that starts later, or starts again, is told the look Fishball sent before it; a refused look is not replayed', async (t) => {
    const w = await hostWorld(t, sdk)
    const args = { icon: null, appearance: { icon: 'rocket', color: 'violet' } }
    w.call(TOOL.identity, args)
    assert.deepEqual(w.send(TOOL.identity, { ...args, appearance: { icon: 'x', color: 'violet' } }), CALL.invalidAppearance)
    await w.setUi(true)
    await w.setUi(false)
    assert.deepEqual((await w.snapshot()).identity, args)
  })
})
