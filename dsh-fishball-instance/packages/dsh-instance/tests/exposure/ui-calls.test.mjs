/**
 * Fishball's sidebar calls end to end: the child-side row's service `dshInstanceUiTools` → `{op: 'ui', name, args}` on the
 * `child-exposure` channel → the host row → the locator's `serveUi` handler, here the drawing row's own (ui/src/host).
 *
 * | Case | Technique | Input | Expected |
 * |---|---|---|---|
 * | XU-EP-01 | EP | the service | apiVersion 1; the four tools, each a closed input schema |
 * | XU-UC-02 | UC | each tool, the drawing row there | its own answer; the snapshot draws it |
 * | XU-EP-03 | EP (refusals) | arguments outside a tool's shape, an unknown tool | invalid-arguments / unsupported-operation; nothing drawn |
 * | XU-DT-04 | DT | no wire / no drawing row / a lost wire / a handler that throws | disconnected / unsupported-operation / operation-failed / operation-failed; never thrown |
 * | XU-ST-05 | ST | an identity sent, then a drawing row starts, stops and starts | each new one is told that identity, no other call |
 * | XU-ST-06 | ST | reports on the wire | exposure() follows them and onChange fires once per change; both stay over a restart of Fishball |
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { until } from '@dsh-instance/test-helpers/wait'
import { createUiState } from '../../ui/src/host/state.js'
import { uiCalls } from '../../ui/src/host/tools.js'
import { NAMES, SETTINGS_EVENTS, UI_CALLS as U, URLS } from './constants.mjs'
import { childWorld, hostWorld } from './world.mjs'

const LOCATOR = 'dshInstanceChild'
const LOOK = Object.freeze({ icon: null, appearance: Object.freeze({ icon: 'rocket', color: 'violet' }) })
const refused = (code) => ({ ok: false, code })
const ACCEPTED = Object.freeze({ ok: true, data: Object.freeze({ accepted: true }) })

/** A ready host and its child on one wire; `serve()` starts a drawing row and answers its state and disposer. */
async function pair(t, sdk, core) {
  const child = await childWorld(t, sdk, { core })
  const host = await hostWorld(t, sdk, { onExposureWire: (wire) => child.attach(wire.child) })
  const locator = host.serviceOf(LOCATOR)
  const serve = () => {
    const state = createUiState({ exposure: () => locator.exposure(), changed: () => {} })
    return { state, stop: locator.serveUi(uiCalls(state)) }
  }
  return { child, host, locator, serve, call: (name, args) => child.serviceOf(U.service).call(name, args) }
}

eachSdk((sdk) => {
  caseTest(sdk, 'XU-EP-01', 'service', 'the child row provides the four tools core offers the model, each with a closed input schema, and withdraws them when it stops', async (t) => {
    const child = await childWorld(t, sdk)
    const service = child.serviceOf(U.service)
    assert.equal(service.apiVersion, U.apiVersion)
    assert.deepEqual(service.tools.map((tool) => tool.name), U.names)
    for (const { name, title, description, inputSchema } of service.tools) {
      assert.ok(title && description, name)
      assert.deepEqual([inputSchema.type, inputSchema.additionalProperties], ['object', false], name)
      assert.ok(inputSchema.required.every((key) => Object.hasOwn(inputSchema.properties, key)), name)
    }
    await child.stop()
    assert.equal(child.serviceOf(U.service), undefined)
  })

  caseTest(sdk, 'XU-UC-02', 'calls', 'a notice, the light, its state and the look cross the wire, answer as the drawing row answers and are drawn', async (t) => {
    const w = await pair(t, sdk)
    const { state } = w.serve()
    assert.deepEqual(await w.call(U.notify, { message: ' Build 42 ', important: true }), ACCEPTED)
    assert.deepEqual(await w.call(U.signal, { important: false }), ACCEPTED)
    assert.deepEqual(await w.call(U.state), { ok: true, data: { count: 1, important: false } })
    assert.deepEqual(await w.call(U.identity, LOOK), ACCEPTED)
    const { notice, identity, light } = state.snapshot()
    assert.deepEqual([notice, identity, light], [{ message: 'Build 42', important: true, count: 1 }, LOOK, { on: true, important: true }])
  })

  caseTest(sdk, 'XU-EP-03', 'refused', 'arguments outside a tool\'s shape and an unknown tool are refused over the wire and draw nothing', async (t) => {
    const w = await pair(t, sdk)
    const { state } = w.serve()
    const before = state.snapshot()
    for (const [name, args] of [[U.notify, { message: 1 }], [U.notify, { message: 'x', url: 'y' }], [U.notify, {}], [U.signal, {}], [U.state, { x: 1 }], [U.identity, {}], [U.identity, { icon: 'fish' }], [U.notify, null], [U.notify, ['x']]]) {
      assert.deepEqual(await w.call(name, args), refused(U.refusal.invalid), name + ' ' + JSON.stringify(args))
    }
    for (const name of ['embed-ui.other', '__proto__', undefined]) assert.deepEqual(await w.call(name, {}), refused(U.refusal.unsupported), String(name))
    assert.deepEqual(state.snapshot(), before)
  })

  caseTest(sdk, 'XU-DT-04', 'nobody answers', 'no wire → disconnected; no drawing row → unsupported-operation; a handler that throws or a lost wire → operation-failed; never thrown', async (t) => {
    const alone = await childWorld(t, sdk)
    const send = (child) => child.serviceOf(U.service).call(U.notify, { message: 'x' })
    assert.deepEqual(await send(alone), refused(U.refusal.disconnected))
    const w = await pair(t, sdk)
    assert.deepEqual(await send(w.child), refused(U.refusal.unsupported))
    const { stop } = w.serve()
    assert.deepEqual(await send(w.child), ACCEPTED)
    stop()
    assert.deepEqual(await send(w.child), refused(U.refusal.unsupported))
    w.locator.serveUi(() => { throw new Error('fbtest') })
    assert.deepEqual(await send(w.child), refused(U.refusal.failed))
    const { wire } = alone.connect((request) => (request.op === 'ui' ? undefined : { ok: true }))
    const answer = send(alone)
    wire.lose()
    assert.deepEqual(await answer, refused(U.refusal.failed))
  })

  caseTest(sdk, 'XU-ST-05', 'identity replay', 'the last look, sent before any drawing row or accepted by one, is told to each row that starts later; a refused look and a notice are not', async (t) => {
    const w = await pair(t, sdk)
    assert.deepEqual(await w.call(U.identity, LOOK), refused(U.refusal.unsupported))
    const first = w.serve()
    assert.deepEqual(first.state.snapshot().identity, LOOK)
    const next = { ...LOOK, appearance: { icon: 'book', color: 'mint' } }
    assert.deepEqual(await w.call(U.identity, next), ACCEPTED)
    assert.deepEqual(await w.call(U.identity, { ...LOOK, appearance: { icon: 'x', color: 'mint' } }), refused('invalid-appearance'))
    await w.call(U.notify, { message: 'x' })
    const second = w.serve()
    assert.deepEqual([second.state.snapshot().identity, second.state.snapshot().notice], [next, null])
    // The first row's late disposer takes nothing from the second.
    first.stop()
    assert.deepEqual(await w.call(U.notify, { message: 'y' }), ACCEPTED)
    assert.equal(second.state.snapshot().notice.message, 'y')
  })

  caseTest(sdk, 'XU-ST-06', 'exposure', 'the locator\'s exposure() is what Fishball last reported; a change fires onChange once, the same value not at all; it stays while Fishball restarts', async (t) => {
    const w = await pair(t, sdk, { url: URLS.token, name: NAMES.kept[0] })
    const reported = { exposedUrl: URLS.token, name: NAMES.kept[0] }
    await until(() => w.locator.exposure().name !== null)
    assert.deepEqual(w.locator.exposure(), reported)
    let changes = 0
    w.locator.onChange(() => { changes += 1 })
    w.child.change({ url: URLS.token, name: NAMES.kept[1] }, SETTINGS_EVENTS.volatile)
    await until(() => w.locator.exposure().name === NAMES.kept[1])
    assert.equal(changes, 1)
    w.child.connect()
    assert.deepEqual(w.locator.exposure(), { ...reported, name: NAMES.kept[1] })
    assert.equal(changes, 1)
  })
})
