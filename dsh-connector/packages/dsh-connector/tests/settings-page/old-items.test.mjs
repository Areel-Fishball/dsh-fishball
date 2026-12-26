// Token items saved with `sidebar` and `displayName`, two fields nothing reads any more, in a real DSH: the connector
// lists the tokens, and saving, changing or dropping the fields never touches the pairing, the credential or a name.
// Techniques: EP of the two fields (absent, both kinds of value, blank); a state transition of a connected agent's item
// for a token the user made and one another plugin opened. Registered once per DSH version of the run.
import assert from 'node:assert/strict'
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { row } from 'dsh-connector-test-helpers/connector-world/rows'
import { BUDGET, HTTP, K1 } from 'dsh-connector-test-helpers/connector-world/constants'
import { connect, createToken, eventually, fresh, handOver, listedIds, okCall, saveTokens, stateOf, tokensOf, userSession } from 'dsh-connector-test-helpers/connector-world/steps'
import { DATA, SURFACE } from 'dsh-connector-test-helpers/connector-world/steps-constants'
import { scenario } from 'dsh-connector-test-helpers/connector-world/world'

const { TOOL } = K1
/** Fixture values; a name is one agent's at a time, so each agent's is made unique. */
const OLD = Object.freeze({
  scenario: 'old-items', agentName: 'Planner', renamed: 'Pilot', label: 'Desk', newLabel: 'Studio',
  fields: Object.freeze({ sidebar: false, displayName: 'Scout' }),
  blank: Object.freeze({ sidebar: true, displayName: '   ' }),
})
const without = ({ sidebar: _sidebar, displayName: _name, ...item }) => item
const entryOf = async (w, key) => (await stateOf(w)).entries.find((entry) => entry.key === key)
async function changeItem(w, key, change) {
  const list = (await tokensOf(w)).map((item) => (item.key === key ? change({ ...item }) : item))
  assert.equal((await saveTokens(w, list)).ok, true, 'the list write was refused')
}
/** A connected agent holding a token the user made, or one another plugin opened. */
async function agent(t, w, byPlugin) {
  const made = byPlugin ? (await w.service(SURFACE.service.tokens, 'open', fresh(DATA.ownerId), { label: OLD.label, create: true })).value : await createToken(w, OLD.label)
  assert.ok(made?.entryKey, 'no token: ' + JSON.stringify(made))
  const id = fresh()
  const client = await connect(t, w, { id, value: made.value })
  const name = fresh(OLD.agentName)
  await okCall(client, TOOL.pair, { name })
  const sub = await client.listen({ resourceSubscriptions: [K1.RESOURCE.events.uri] }, { timeout: BUDGET.rpcMs })
  t.after(() => sub.close().catch(() => {}))
  assert.ok(await eventually(async () => (await entryOf(w, made.entryKey))?.connected === true), 'the agent did not connect')
  return { key: made.entryKey, id, name, client }
}
const snapshot = async (w) => {
  const answer = await w.owner('GET', SURFACE.route.uiState)
  assert.equal(answer.status, HTTP.ok, answer.text)
  return answer.json.state
}

forEachVersion((sdk) => {
  row(sdk, 'SIDEBAR-EP-02', 'fields', 'an item with both fields: its state entry is the same as without them, and names neither', async (t) => {
    const w = await scenario(sdk, OLD.scenario)
    const { entryKey } = await createToken(w, fresh(OLD.label))
    const before = await entryOf(w, entryKey)
    await changeItem(w, entryKey, (item) => ({ ...item, ...OLD.fields }))
    assert.deepEqual(await entryOf(w, entryKey), before)
    assert.deepEqual(Object.keys(OLD.fields).filter((field) => Object.hasOwn(before, field)), [])
  })

  row(sdk, 'SIDEBAR-EP-03', 'kept', 'DSH keeps both fields as written through a later write of another item, and drops them with a write without them; the label never changes', async () => {
    const w = await scenario(sdk, OLD.scenario)
    const [a, other] = [await createToken(w, OLD.label), await createToken(w, fresh(OLD.label))]
    const item = async () => (await tokensOf(w)).find((i) => i.key === a.entryKey)
    const plain = await item()
    for (const fields of [OLD.fields, OLD.blank]) {
      await changeItem(w, a.entryKey, (i) => ({ ...i, ...fields }))
      await changeItem(w, other.entryKey, (i) => ({ ...i, enabled: !i.enabled }))
      assert.deepEqual(await item(), { ...plain, ...fields })
      assert.equal((await entryOf(w, a.entryKey)).label, OLD.label)
    }
    await changeItem(w, a.entryKey, without)
    assert.deepEqual(await item(), plain)
  })

  for (const [kind, byPlugin] of [['made by the user', false], ['opened by a plugin', true]]) {
    row(sdk, 'SIDEBAR-ST-02', 'never a revocation, ' + kind, `${kind}, connected: the fields set, then blank, then renamed and written without them as the settings page does: it stays enabled, connected and paired, and its credential works; switched off → still listed, disabled`, async (t) => {
      const w = await scenario(sdk, OLD.scenario)
      const a = await agent(t, w, byPlugin)
      for (const change of [(i) => ({ ...i, ...OLD.fields }), (i) => ({ ...i, ...OLD.blank }), (i) => ({ ...without(i), label: OLD.newLabel })]) {
        await changeItem(w, a.key, change)
        const entry = await entryOf(w, a.key)
        assert.deepEqual([entry.enabled, entry.connected, entry.paired, entry.id, entry.name], [true, true, true, a.id, a.name], JSON.stringify(entry))
        assert.deepEqual(await listedIds(a.client), [])
      }
      assert.equal((await entryOf(w, a.key)).label, OLD.newLabel)
      await changeItem(w, a.key, (i) => ({ ...i, ...OLD.fields, enabled: false }))
      assert.ok(await eventually(async () => (await entryOf(w, a.key))?.enabled === false), 'the entry is gone or still enabled')
    })
  }

  row(sdk, 'SNAP-ST-05', 'agent name', `the agent "${OLD.agentName}" with displayName "${OLD.fields.displayName}" saved: its Hand over target and its mark keep "${OLD.agentName}" → set_name "${OLD.renamed}" → both follow; the token label never moves`, async (t) => {
    const w = await scenario(sdk, OLD.scenario)
    const a = await agent(t, w, false)
    const target = async () => (await snapshot(w)).targets.find((entry) => entry.id === a.id)
    const names = async () => ({ target: (await target())?.name, mark: (await snapshot(w)).marks.find((m) => m.principal.id === a.id)?.principal.name })
    const expectNames = async (name) => {
      const want = { target: name, mark: name }
      await eventually(async () => JSON.stringify(await names()) === JSON.stringify(want))
      assert.deepEqual(await names(), want)
    }
    const { sessionId } = await userSession(w)
    await handOver(w, sessionId, (await target()).key)
    await expectNames(a.name)
    await changeItem(w, a.key, (i) => ({ ...i, ...OLD.fields }))
    await expectNames(a.name)
    const renamed = fresh(OLD.renamed)
    await okCall(a.client, TOOL.setName, { name: renamed })
    await expectNames(renamed)
    assert.equal((await entryOf(w, a.key)).label, OLD.label)
  })
})
