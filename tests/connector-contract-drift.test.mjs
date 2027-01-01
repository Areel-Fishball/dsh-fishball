/**
 * Drift check for fishball-test-helpers' vendored connector contract
 * (dsh-fishball/packages/test-helpers/connector-contract/mcp-schema). Fishball talks to a connector over MCP and to
 * connectors of other DSHs, older ones included, so its tests keep the contract of 1.4.0 as a fixture; the connector itself
 * is its own repository and an npm dependency here. Everything the installed connector still publishes must have the
 * fixture's value, apart from the 1.5.0 changes listed below. 1.6.0's worktrees are in the fixture already: while an older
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
const WITHDRAWN_TOOL = 'set_access_url'
/** What 1.6.0 added (WORKTREES): a tool, and session_start's `worktree` with its sentence and its part of the answer. */
const WORKTREE_TOOL = 'worktree_close'
const hasWorktrees = installed.TOOL_NAMES.includes(WORKTREE_TOOL)
function withoutWorktree(tool) {
  const { description, inputSchema, outputSchema, ...rest } = structuredClone(tool)
  for (const { properties } of [inputSchema, ...outputSchema.oneOf]) delete properties.worktree
  return { ...rest, description: description.replace(/ With worktree, [^.]*\./, ''), inputSchema, outputSchema }
}
/** The fixture's tools as the installed connector has to list them. */
const expected = fixture.TOOLS.filter(({ name }) => name !== WITHDRAWN_TOOL && (hasWorktrees || name !== WORKTREE_TOOL))
  .map((tool) => (tool.name === fixture.TOOL.sessionStart && !hasWorktrees ? withoutWorktree(tool) : tool))
/** The exports 1.5.0 narrowed, each with the members it lost or changed. */
const CHANGED = Object.freeze({
  EVENT_PAYLOAD_SCHEMA: ['retirement'], QUEUE: ['contributedRefused'], REFUSAL: ['noAgent', 'successorUnpaired'], RESOURCE: ['record'],
  RETIREMENT_REASON: ['contributorWithdrawn', 'reissued'], TOOL: ['setAccessUrl', ...(hasWorktrees ? [] : ['worktreeClose'])],
})
const TOOL_LISTS = Object.freeze(['TOOLS', 'TOOL_NAMES'])
const same = (a, b) => { try { assert.deepEqual(a, b); return true } catch { return false } }

test('CC-DRIFT-DT-01 the installed connector publishes every export of the fixture except the withdrawn ones, and no other', () => {
  assert.deepEqual(Object.keys(fixture).filter((name) => !(name in installed)).sort(), [...REMOVED])
  assert.deepEqual(Object.keys(installed).filter((name) => !(name in fixture)), [])
})

for (const [name, value] of Object.entries(installed)) {
  if (typeof value === 'function' || TOOL_LISTS.includes(name)) continue
  test('CC-DRIFT-EP-01 ' + name + (CHANGED[name] ? ' differs only in ' + CHANGED[name].join(', ') : ' equals the fixture'), () => {
    if (!CHANGED[name]) return assert.deepEqual(value, fixture[name])
    const members = new Set([...Object.keys(value), ...Object.keys(fixture[name])])
    assert.deepEqual([...members].filter((key) => !same(value[key], fixture[name][key])).sort(), CHANGED[name])
  })
}

test('CC-DRIFT-EP-02 the installed connector lists the fixture\'s tools without ' + WITHDRAWN_TOOL + (hasWorktrees ? '' : ' and 1.6.0\'s worktrees'), () => {
  assert.deepEqual([...installed.TOOL_NAMES], expected.map(({ name }) => name))
  assert.deepEqual(installed.TOOLS, expected)
})
