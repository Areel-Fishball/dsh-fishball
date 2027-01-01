/**
 * EXT-AGENTS: a connected DSH's external agents for the owner's page (DESIGN §50): core's two routes over the connector's `agents_list` and
 * `agents_install`, and who can press the second one.
 *
 * Level: system, a booted DSH with core and fake target DSHs (wire/world.mjs). The connector's own half runs with the real plugin in the connector's repository.
 * Techniques: EP (new / older / unknown / unreachable DSH; what a model is offered), ST (not installed → installing → ready).
 */
import assert from 'node:assert/strict'
import * as K1 from 'fishball-test-helpers/connector-contract/mcp-schema'
import { caseTest } from 'fishball-test-helpers/cases'
import { connectorTools, SEAM_TARGETS, toolNameOf } from './support/targets-oracle.mjs'
import { fakeTarget, multiWorld } from './wire/world.mjs'

const ID = 'EXT-AGENTS'
const { route: ROUTE, http: HTTP, refusal: REFUSAL } = SEAM_TARGETS
const S = K1.AGENTS_STATE
const OURS = Object.freeze([K1.TOOL.agentsList, K1.TOOL.agentsInstall])
const open = multiWorld()
const press = async (w, route, targetId) => { const { status, json } = await w.route(route, { [ROUTE.targetIdField]: targetId }); return { status, json } }

/** A DSH whose connector knows external agents; `box.state` is what it answers. */
async function newDsh() {
  const box = { state: { state: S.notInstalled, offered: '0.9.2', agents: [] }, calls: [] }
  const fake = await fakeTarget({
    name: 'fbtest-new-DSH',
    onTool: (name, args) => {
      if (!OURS.includes(name)) return undefined
      box.calls.push({ name, args })
      if (name === K1.TOOL.agentsInstall) box.state = { state: S.installing, agents: [] }
      return box.state
    },
  })
  return { box, fake }
}

caseTest(ID, 'ST', 'the page reads the list and the owner\'s press installs: the connector\'s own answers come back, one call each, without arguments', async () => {
  const w = await open()
  const { box, fake } = await newDsh()
  const { targetId } = await w.connect(fake)
  assert.deepEqual(await press(w, ROUTE.agents, targetId), { status: HTTP.ok, json: { ok: true, ...box.state } })
  assert.deepEqual(await press(w, ROUTE.installAgents, targetId), { status: HTTP.ok, json: { ok: true, state: S.installing, agents: [] } })
  box.state = { state: S.ready, version: '0.9.2', agents: [{ agent: 'codex', name: 'Codex', reasoningEfforts: ['high'], models: [] }] }
  assert.deepEqual(await press(w, ROUTE.agents, targetId), { status: HTTP.ok, json: { ok: true, ...box.state } })
  assert.deepEqual(box.calls, [OURS[0], OURS[1], OURS[0]].map((name) => ({ name, args: {} })))
})

caseTest(ID, 'EP', 'a model is offered the list and never the installation', async () => {
  const w = await open()
  const { fake } = await newDsh()
  const { view } = await w.connect(fake)
  const names = (await w.tools()).map(({ name }) => name)
  const offered = (raw) => names.includes(toolNameOf({ targetId: view.targetId, endpointEpoch: view.endpointEpoch, serverName: view.serverName, name: view.name }, raw))
  assert.deepEqual(OURS.map(offered), [true, false])
})

caseTest(ID, 'EP', 'an older connector, an unknown DSH and one that is gone are refused, each with its own code and with nothing sent', async () => {
  const w = await open()
  const older = await fakeTarget({ name: 'fbtest-old-DSH', tools: connectorTools(K1.TOOLS).filter(({ name }) => !OURS.includes(name)) })
  const { targetId } = await w.connect(older)
  const from = Date.now()
  for (const route of [ROUTE.agents, ROUTE.installAgents]) {
    assert.deepEqual(await press(w, route, targetId), { status: HTTP.conflict, json: { ok: false, code: K1.REFUSAL.unsupportedOperation } })
    assert.deepEqual(await press(w, route, 'd-none'), { status: HTTP.notFound, json: { ok: false, code: REFUSAL.unknownTarget } })
  }
  assert.deepEqual(older.requestsAfter(from).filter(({ body }) => OURS.some((name) => String(body).includes(name))), [])
  const { fake, box } = await newDsh()
  const gone = await w.connect(fake)
  await fake.drop()
  await w.until(gone.targetId, (view) => view.state !== SEAM_TARGETS.state.connected, 'lost')
  assert.deepEqual(await press(w, ROUTE.installAgents, gone.targetId), { status: HTTP.conflict, json: { ok: false, code: 'disconnected' } })
  assert.deepEqual(box.calls, [])
})
