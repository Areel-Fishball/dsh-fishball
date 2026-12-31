/**
 * The hosted parent's sidebar tools (src/targets/host-tools.js): dsh-instance's `dshInstanceUiTools` added to the
 * parent's link. Unit level: a fake context and a fake link with a private field, as core's own link has.
 * Techniques: DT (service absent / present / another version × what the link lists), EP (host tool vs connector tool).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { SEAM_HOST_TOOLS } from '../contracts/constants.js'
import { createHostTools, withHostTools } from '../src/targets/host-tools.js'

const NOTIFY = 'embed-ui.notify'
const SESSIONS = 'sessions_list'
const named = (name, from) => ({ name, description: from })

class FakeLink {
  #status = 'connected'
  #tools
  listeners = new Set()
  calls = []
  constructor(tools) { this.#tools = tools }
  tools() { return this.#tools }
  status() { return this.#status }
  onTools(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  list(tools) { this.#tools = tools; for (const fn of this.listeners) fn(tools) }
  async callTool(name, args, options) { this.calls.push([name, args, options]); return { ok: true, from: 'connector' } }
}

function world(tools) {
  let service
  const appeared = []
  const calls = []
  const ctx = { get: () => service, inject: (_names, fn) => { appeared.push(fn) } }
  const provide = (apiVersion = SEAM_HOST_TOOLS.apiVersion) => {
    service = { apiVersion, tools: [named(NOTIFY, 'host')], call: async (...args) => { calls.push(args); return { ok: true, from: 'host' } } }
    for (const fn of appeared) fn()
  }
  const inner = new FakeLink(tools)
  const { link, dispose } = withHostTools(inner, createHostTools(ctx))
  const heard = []
  link.onTools((list) => heard.push(list.map(({ description }) => description)))
  return { inner, link, dispose, provide, withdraw: () => { service = undefined }, calls, heard }
}
const from = (link) => link.tools().map(({ name, description }) => [name, description])

caseTest('HOST-TOOLS-DT-01', 'service absent, then present', 'without the service the list is the link\'s; when it appears the list is announced with its tool added; the other members work on the link itself', {}, async () => {
  const w = world([named(SESSIONS, 'connector')])
  assert.deepEqual(from(w.link), [[SESSIONS, 'connector']])
  w.provide()
  assert.deepEqual(from(w.link), [[SESSIONS, 'connector'], [NOTIFY, 'host']])
  assert.deepEqual(w.heard, [['connector', 'host']])
  assert.equal(w.link.status(), 'connected')
})
caseTest('HOST-TOOLS-DT-02', 'an older connector', 'a connector that still contributes the same tool: listed once, and answered by the host', {}, async () => {
  const w = world([named(SESSIONS, 'connector'), named(NOTIFY, 'connector')])
  w.provide()
  assert.deepEqual(from(w.link), [[SESSIONS, 'connector'], [NOTIFY, 'host']])
  assert.equal((await w.link.callTool(NOTIFY, { message: 'hi' })).from, 'host')
  assert.deepEqual(w.calls, [[NOTIFY, { message: 'hi' }]])
  assert.deepEqual(w.inner.calls, [])
})
caseTest('HOST-TOOLS-DT-03', 'nothing listed', 'a link that lists nothing yet stays empty and announces nothing for the service; its first list carries the host tool', {}, async () => {
  const w = world([])
  w.provide()
  assert.deepEqual(w.link.tools(), [])
  assert.deepEqual(w.heard, [])
  w.inner.list([named(SESSIONS, 'connector')])
  assert.deepEqual(w.heard, [['connector', 'host']])
})
caseTest('HOST-TOOLS-DT-04', 'another version', 'a service of another apiVersion adds nothing', {}, async () => {
  const w = world([named(SESSIONS, 'connector')])
  w.provide(SEAM_HOST_TOOLS.apiVersion + 1)
  assert.deepEqual(from(w.link), [[SESSIONS, 'connector']])
})
caseTest('HOST-TOOLS-EP-05', 'connector tools', 'every other call reaches the connector with its options', {}, async () => {
  const w = world([named(SESSIONS, 'connector')])
  w.provide()
  const options = { signal: new AbortController().signal }
  assert.equal((await w.link.callTool(SESSIONS, { limit: 1 }, options)).from, 'connector')
  assert.deepEqual(w.inner.calls, [[SESSIONS, { limit: 1 }, options]])
})
caseTest('HOST-TOOLS-ST-06', 'disposed', 'after dispose the link\'s lists are no longer followed', {}, async () => {
  const w = world([named(SESSIONS, 'connector')])
  w.provide()
  w.dispose()
  w.heard.length = 0
  w.inner.list([named(NOTIFY, 'connector')])
  assert.deepEqual(w.heard, [])
  assert.equal(w.inner.listeners.size, 0)
})
