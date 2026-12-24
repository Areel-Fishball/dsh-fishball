/**
 * RECORD-HTTP: the record over a real DSH with the connector installed, read by the stock MCP client
 * (requirement 11). One DSH process for every row.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName } from 'dsh-connector-test-helpers/cases'
import { BUDGET, FIXTURE } from 'dsh-connector-test-helpers/connector-world/constants'
import { connect, createToken, eventually, fresh, managedSession, okCall, paired } from 'dsh-connector-test-helpers/connector-world/steps'
import { toolDefinitions } from 'dsh-connector-test-helpers/connector-world/multi'
import { scenario } from 'dsh-connector-test-helpers/connector-world/world'
import { RESOURCE, TOOL } from '../../mcp-schema/index.js'

const FRESH = { timeout: BUDGET.rpcMs, cacheMode: 'refresh' }
const UPDATED = 'notifications/resources/updated'
async function readRecord(client, sessionId, query = '') {
  const uri = RESOURCE.record.subscription(sessionId) + query
  const { contents } = await client.readResource({ uri }, FRESH)
  assert.deepEqual([contents.length, contents[0].uri, contents[0].mimeType], [1, uri, RESOURCE.record.mimeType])
  return JSON.parse(contents[0].text)
}

export function registerEndpointCases(sdk) {
  const row = (part, title, fn) => test(caseName(sdk, 'RECORD-HTTP', part, title), { timeout: BUDGET.testMs }, async (t) => fn(t, await scenario(sdk, 'record')))

  row('UC full', 'the manager reads the record, page by page, and is told of a new turn', async (t, w) => {
    const { client, principalKey } = await paired(t, w)
    const { sessionId } = await managedSession(w, principalKey)
    const page = await readRecord(client, sessionId)
    assert.equal(page.ok, true, JSON.stringify(page))
    assert.ok(page.entries.some((e) => e.type === 'message' && e.role === 'user'))
    assert.ok(page.entries.some((e) => e.type === 'turn' && e.state === 'ended' && e.outcome === 'completed'))
    const last = page.entries.at(-1)
    assert.deepEqual((await readRecord(client, sessionId, `?before=${last.pos}`)).entries, page.entries.slice(0, -1))
    assert.deepEqual((await readRecord(client, sessionId, `?entry=${last.id}`)).entries, [last])
    assert.equal((await readRecord(client, sessionId, '?after=x')).code, 'invalid-arguments')

    const told = []
    client.setNotificationHandler(UPDATED, ({ params }) => { told.push(params.uri) })
    const uri = RESOURCE.record.subscription(sessionId)
    const stream = await client.listen({ resourceSubscriptions: [uri] }, { timeout: BUDGET.rpcMs })
    t.after(() => stream.close().catch(() => {}))
    await okCall(client, TOOL.sessionMessage, { sessionId, message: FIXTURE.message, attachments: [] })
    let changed
    assert.ok(await eventually(async () => {
      changed = await readRecord(client, sessionId, `?after=${page.next}`)
      return changed.entries.some((e) => e.role === 'principal' && e.text === FIXTURE.message) && told.includes(uri)
    }), `no hint or no new entry: ${JSON.stringify({ told, changed })}`)
  })
  row('DT another manager', 'is refused', async (t, w) => {
    const owner = await paired(t, w)
    const other = await paired(t, w)
    const { sessionId } = await managedSession(w, owner.principalKey)
    assert.deepEqual(await readRecord(other.client, sessionId), { ok: false, code: 'forbidden' })
    assert.deepEqual(await readRecord(owner.client, FIXTURE.unknownSession), { ok: false, code: 'unknown-session' })
  })
  row('DT pair-only', 'a caller that has only the pair scope cannot read it', async (t, w) => {
    const owner = await paired(t, w)
    const { sessionId } = await managedSession(w, owner.principalKey)
    const made = await createToken(w, fresh('record-pair-only'))
    const client = await connect(t, w, { id: fresh('record-pair-only'), value: made.value })
    assert.deepEqual((await toolDefinitions(client)).map((tool) => tool.name), [TOOL.pair], 'fixture: the caller is pair-only')
    await assert.rejects(readRecord(client, sessionId), (error) => error.name !== 'AssertionError')
  })
  row('EP tools', 'tools/list offers no record tool, and no tool names the resource', async (t, w) => {
    const { client } = await paired(t, w)
    const tools = await toolDefinitions(client)
    assert.ok(tools.some((tool) => tool.name === TOOL.sessionRead))
    assert.deepEqual(tools.filter((tool) => /record/i.test(tool.name) || JSON.stringify(tool).includes('dsh-agent://session')).map((tool) => tool.name), [])
  })
}
