/**
 * The settings card's routes (routes.js JSDoc; README "Settings card"; QD1 = B): owner-only DSH Fetch
 * routes, JSON, no-store. GET status → {state, code, detail, notice, withoutPlugins, linked, launch}
 * (`linked` null when nothing can say); POST restart {withoutPlugins?: true} → the status after it, with
 * `refused` when refused; POST reconnect → reconnect()'s answer; POST open {lang, view} → one
 * admission into Fishball's page or its Plugins page under the page's own loopback hostname. None
 * carries a token.
 *
 * Techniques: EP over linked, restart bodies, Host headers (served / upper-case / non-loopback) and
 * open bodies.
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { FIXTURE, HOSTNAME, K3, NOTICE, ROUTE, TICKET } from './constants.mjs'
import { NO_PORT } from '../support/constants.mjs'
import { instanceServiceDefaults } from '../support/fakes.mjs'
import { routeContext } from './fakes.mjs'
import { routesWorld } from './worlds.mjs'

/** A settings-page service as routes.js's JSDoc names it, recording its calls. */
function routeService(over = {}) {
  const calls = { restart: [], reconnect: 0, open: [] }
  let state = K3.state.ready
  const service = {
    ...instanceServiceDefaults(),
    status: () => ({ state, code: null, detail: FIXTURE.detail }),
    async restart(options) { calls.restart.push(options); state = K3.state.starting; return service.status() },
    async reconnect() { calls.reconnect += 1; return { ok: false, code: K3.refusal.connectorMissing } },
    // As the K3 locator's admit answers: a served loopback name gets a URL, any other is refused.
    async open(request) {
      calls.open.push(request)
      if (!HOSTNAME.served.includes(request.hostname)) return { ok: false, code: K3.refusal.hostname }
      return { ok: true, url: `http://${request.hostname}:${FIXTURE.port}${TICKET.path}?ticket=t` }
    },
    ...over,
  }
  return { service, calls }
}

eachSdk((sdk) => {
  const world = (over) => { const s = routeService(over); return routesWorld(sdk, s.service, routeContext()).then((r) => ({ ...r, ...s })) }

  caseTest(sdk, 'ROUTES', 'status', 'GET /api/dsh-instance/status → 200 JSON no-store {state, code, detail, notice, withoutPlugins, linked, launch}', async () => {
    const r = await world({ notice: () => NOTICE })
    const out = await r.call('GET', ROUTE.status)
    assert.equal(out.status, ROUTE.ok)
    assert.match(out.headers.get('content-type'), ROUTE.json)
    assert.equal(out.headers.get('cache-control'), ROUTE.noStore)
    assert.deepEqual(out.json, { state: K3.state.ready, code: null, detail: FIXTURE.detail, notice: NOTICE, withoutPlugins: false, linked: null, launch: NO_PORT })
  })
  for (const [linked, answered] of [[true, true], [false, false], [undefined, null]]) {
    caseTest(sdk, 'ROUTES', 'status linked', `GET status: linked() ${linked} → linked ${answered}`, async () => {
      const r = await world({ linked: () => linked })
      assert.equal((await r.call('GET', ROUTE.status)).json.linked, answered)
    })
  }
  caseTest(sdk, 'ROUTES', 'status launch', "GET status carries the service's launch() as it answers (a busy requested port)", async () => {
    const r = await world({ launch: () => ({ ...FIXTURE.busyLaunch }) })
    assert.deepEqual((await r.call('GET', ROUTE.status)).json.launch, FIXTURE.busyLaunch)
  })
  caseTest(sdk, 'ROUTES', 'status safe start', 'GET status says withoutPlugins: true while the running start left the plugins out', async () => {
    const r = await world({ withoutPlugins: () => true })
    assert.equal((await r.call('GET', ROUTE.status)).json.withoutPlugins, true)
  })
  for (const [body, withoutPlugins] of [[{}, false], [{ withoutPlugins: true }, true], [{ withoutPlugins: false }, false], [{ withoutPlugins: 'true' }, false]]) {
    caseTest(sdk, 'ROUTES', 'restart', `POST restart ${JSON.stringify(body)} → one restart ${withoutPlugins ? 'without' : 'with'} the plugins, and the status after it`, async () => {
      const r = await world()
      const out = await r.call('POST', ROUTE.restart, { body })
      assert.deepEqual(r.calls.restart, [{ withoutPlugins }])
      assert.deepEqual(Object.keys(out.json).sort(), [...ROUTE.statusKeys].sort())
      assert.equal(out.json.state, K3.state.starting)
    })
  }
  caseTest(sdk, 'ROUTES', 'restart refused', 'a refused restart adds refused: <code> to the status', async () => {
    const refused = await world({ restart: async () => ({ refused: ROUTE.disabled }) })
    const { refused: code, ...status } = (await refused.call('POST', ROUTE.restart, { body: {} })).json
    assert.equal(code, ROUTE.disabled)
    assert.deepEqual(Object.keys(status).sort(), [...ROUTE.statusKeys].sort())
  })
  caseTest(sdk, 'ROUTES', 'reconnect', "POST /api/dsh-instance/reconnect answers reconnect()'s result as it is", async () => {
    const r = await world()
    const out = await r.call('POST', ROUTE.reconnect, { body: {} })
    assert.equal(r.calls.reconnect, 1)
    assert.deepEqual(out.json, { ok: false, code: K3.refusal.connectorMissing })
  })
  for (const [hostHeader, hostname] of [[`${HOSTNAME.ipv4}:${FIXTURE.port}`, HOSTNAME.ipv4], [`${HOSTNAME.localhost}:${FIXTURE.port}`, HOSTNAME.localhost], [`${HOSTNAME.upper}:${FIXTURE.port}`, HOSTNAME.localhost]]) {
    caseTest(sdk, 'ROUTES', 'open', `POST open under Host ${hostHeader} → {ok: true, url}; open was asked for hostname ${hostname}, the lang and the view`, async () => {
      const r = await world()
      const out = await r.call('POST', ROUTE.open, { body: { lang: K3.langs[0], view: ROUTE.openViews[0] }, host: hostHeader })
      assert.equal(out.json?.ok, true, out.text)
      assert.equal(typeof out.json.url, 'string')
      assert.deepEqual(r.calls.open, [{ hostname, lang: K3.langs[0], view: ROUTE.openViews[0] }])
    })
  }
  for (const name of [HOSTNAME.refused[0], HOSTNAME.refused[1]]) {
    caseTest(sdk, 'ROUTES', 'open', `POST open under a non-loopback Host ${name} → {ok: false, code: hostname-refused}; no URL`, async () => {
      const r = await world()
      const out = await r.call('POST', ROUTE.open, { body: { lang: K3.langs[1], view: ROUTE.openViews[0] }, host: `${name}:${FIXTURE.port}` })
      assert.deepEqual(out.json, { ok: false, code: K3.refusal.hostname })
      assert.deepEqual(r.calls.open.filter((o) => HOSTNAME.served.includes(o.hostname)), [])
    })
  }
  for (const view of ROUTE.openViews) {
    caseTest(sdk, 'ROUTES', 'open view', `POST open {view: ${view}} asks for that page of Fishball`, async () => {
      const r = await world()
      assert.equal((await r.call('POST', ROUTE.open, { body: { lang: K3.langs[1], view } })).json.ok, true)
      assert.deepEqual(r.calls.open.map((o) => o.view), [view])
    })
  }
  const [lang, view] = [K3.langs[0], ROUTE.openViews[0]]
  for (const body of [{}, { lang }, { view }, { lang: 'fr', view }, { lang, view: 'settings' }, { lang, view, more: 1 }, 'not json']) {
    caseTest(sdk, 'ROUTES', 'open', `POST open with body ${JSON.stringify(body)} → 400, no admission asked`, async () => {
      const r = await world()
      const out = await r.call('POST', ROUTE.open, { body })
      assert.equal(out.status, ROUTE.badRequest)
      assert.deepEqual(out.json, { ok: false, code: K3.refusal.invalid })
      assert.deepEqual(r.calls.open, [])
    })
  }
  caseTest(sdk, 'ROUTES', 'set', 'the row serves exactly GET status and POST restart, reconnect, open', async () => {
    const r = await world()
    assert.deepEqual(r.routes.map((route) => route.methods.join() + ' ' + route.path).sort(),
      ['GET ' + ROUTE.status, ...[ROUTE.restart, ROUTE.reconnect, ROUTE.open].map((path) => 'POST ' + path)].sort())
  })
  caseTest(sdk, 'ROUTES', 'secret', 'no route answer carries a token: status, restart, reconnect, open', async () => {
    const r = await world()
    const answers = [
      await r.call('GET', ROUTE.status), await r.call('POST', ROUTE.restart, { body: {} }),
      await r.call('POST', ROUTE.reconnect, { body: {} }), await r.call('POST', ROUTE.open, { body: { lang: K3.langs[1], view: ROUTE.openViews[0] } }),
    ]
    assert.deepEqual(answers.map((a) => a.status), answers.map(() => ROUTE.ok))
    assert.equal(answers.map((a) => a.text).join('\n').includes(FIXTURE.planted), false)
  })
})
