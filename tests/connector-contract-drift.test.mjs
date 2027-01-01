/**
 * Drift check for fishball-test-helpers' vendored connector contract
 * (dsh-fishball/packages/test-helpers/connector-contract/mcp-schema). Fishball talks to a connector over MCP and to
 * connectors of other DSHs, older ones included, so its tests keep the contract of 1.4.0 as a fixture; the connector itself
 * is its own repository and an npm dependency here. Everything the installed connector still publishes must have the
 * fixture's value, apart from the 1.5.0 changes listed below. 1.6.0's external agents are in the fixture already: while an older
 * connector is installed, they are all it may lack. Techniques: EP over the shared exports; DT over (removed, changed, same).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import * as installed from 'dsh-agent-connector/mcp-schema'

/** Read by its path: the bundle does not depend on the test helpers. */
const fixture = await import(pathToFileURL(path.join(import.meta.dirname, '..', 'dsh-fishball', 'packages', 'test-helpers', 'connector-contract', 'mcp-schema', 'index.js')))

/** What 1.5.0 withdrew: the tools and events other plugins could add, and the names only the DSH side's own client used. */
const REMOVED = Object.freeze(['CONTRIBUTED_PAYLOAD_SCHEMA', 'CONTRIBUTED_TYPE_PREFIX', 'LINK_REFUSAL', 'TARGET_CODE', 'TARGET_STATE'])
/** What 1.6.0 added (EXTERNAL-AGENTS): two tools, their words, session_start's `agent` with its sentence and a permission's `agent`. */
const AGENT_TOOLS = Object.freeze(['agents_list', 'agents_install'])
const AGENT_WORDS = Object.freeze(['AGENTS_PROBLEM', 'AGENTS_STATE'])
const hasAgents = installed.TOOL_NAMES.includes(AGENT_TOOLS[0])
/** `schema` without any property `agent`, at every depth. */
const withoutAgent = (schema) => (schema === null || typeof schema !== 'object' ? schema : Array.isArray(schema) ? schema.map(withoutAgent)
  : Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, key === 'properties' ? withoutAgent(Object.fromEntries(Object.entries(value).filter(([name]) => name !== 'agent'))) : withoutAgent(value)])))
const olderTool = ({ description, ...rest }) => ({ ...withoutAgent(rest), description: description.replace(/ With agent \(from agents_list\).*$/, '') })
/** The fixture's `value` of the export `name` as the installed connector has to have it. */
const expected = (name, value) => (hasAgents || !/SCHEMA|TOOLS/.test(name) ? value : name === 'TOOLS' ? value.filter((tool) => !AGENT_TOOLS.includes(tool.name)).map(olderTool) : withoutAgent(value))
/** The exports 1.5.0 narrowed, each with the members it lost or changed. */
const CHANGED = Object.freeze({
  EVENT_PAYLOAD_SCHEMA: ['retirement'], QUEUE: ['contributedRefused'], REFUSAL: ['noAgent', 'successorUnpaired'], RESOURCE: ['record'],
  RETIREMENT_REASON: ['contributorWithdrawn', 'reissued'], TOOL: hasAgents ? ['setAccessUrl'] : ['agentsInstall', 'agentsList', 'setAccessUrl'],
})
const WITHDRAWN_TOOL = 'set_access_url'
const TOOL_LISTS = Object.freeze(['TOOLS', 'TOOL_NAMES'])
const same = (a, b) => { try { assert.deepEqual(a, b); return true } catch { return false } }

test('CC-DRIFT-DT-01 the installed connector publishes every export of the fixture except the withdrawn ones, and no other', () => {
  assert.deepEqual(Object.keys(fixture).filter((name) => !(name in installed)).sort(), [...REMOVED, ...(hasAgents ? [] : AGENT_WORDS)].sort())
  assert.deepEqual(Object.keys(installed).filter((name) => !(name in fixture)), [])
})

for (const [name, value] of Object.entries(installed)) {
  if (typeof value === 'function' || TOOL_LISTS.includes(name)) continue
  test('CC-DRIFT-EP-01 ' + name + (CHANGED[name] ? ' differs only in ' + CHANGED[name].join(', ') : ' equals the fixture'), () => {
    const wanted = expected(name, fixture[name])
    if (!CHANGED[name]) return assert.deepEqual(value, wanted)
    const members = new Set([...Object.keys(value), ...Object.keys(wanted)])
    assert.deepEqual([...members].filter((key) => !same(value[key], wanted[key])).sort(), CHANGED[name])
  })
}

test('CC-DRIFT-EP-02 the installed connector lists the fixture\'s tools without ' + WITHDRAWN_TOOL + (hasAgents ? '' : ' and 1.6.0\'s external agents'), () => {
  const tools = expected('TOOLS', fixture.TOOLS).filter(({ name }) => name !== WITHDRAWN_TOOL)
  assert.deepEqual([...installed.TOOL_NAMES], tools.map(({ name }) => name))
  assert.deepEqual(installed.TOOLS, tools)
})
