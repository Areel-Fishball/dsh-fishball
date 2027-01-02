/**
 * Fishball's own sessions on a coding agent (src/own-agents/), against a DSH-NTR of this file: the agent's prompt is a stream the case
 * writes, and its tool calls come over the real MCP server. What needs the real plugin and DSH is in the design's trial record.
 * Techniques: ST (a turn over DSH's steps), EP, BVA (how long a call is held), DT (who may stay silent), error guessing (a lost session, a closed connection).
 */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { format } from 'node:util'
import { wakeClassOf, wakeSource, WAKE_ORIGIN } from 'fishball-shared/wake-source'
import { importBound } from 'fishball-test-helpers/bind'
import { storageContext } from './identity/storage.mjs'

const SRC = path.join(import.meta.dirname, '..', 'src', 'own-agents')
const module = (file) => importBound(path.join(SRC, file))
const LOGGER = Object.freeze({ warn() {}, error() {} })
const row = (id, title, fn) => test(`OWNA-${id} ${title}`, { timeout: 20_000 }, fn)
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
const user = (text, kind = 'user') => ({ role: 'user', content: [{ type: 'text', text }], source: { kind } })
const said = (model, text, provider = 'fishball-agents') => ({ role: 'assistant', content: [{ type: 'text', text }], source: { kind: 'model', provider, model } })
const SYSTEM = { role: 'system', content: [{ type: 'text', text: 'YOUR ROLE' }] }
const TOOL = { name: 'board', description: 'd', parameters: { type: 'object', properties: {} } }

const STOP = { type: 'finish', reason: { kind: 'stop' } }
const say = (text) => [{ type: 'block-start', index: 0, blockType: 'text' }, { type: 'text-delta', index: 0, text }]
/** An answer whose words do not matter: one without any is a failure. */
const OK = [...say('ok'), STOP]
/** An agent's answer the case writes while it is read. */
function script() {
  const waiting = []
  const chunks = []
  let over = false
  const wake = () => { for (const go of waiting.splice(0)) go() }
  return {
    push(...more) { chunks.push(...more); wake() },
    end(...more) { chunks.push(...more); over = true; wake() },
    async * read(signal) {
      while (true) {
        if (signal?.aborted) return
        if (chunks.length > 0) yield chunks.shift()
        else if (over) return
        else await new Promise((resolve) => { waiting.push(resolve); signal?.addEventListener('abort', resolve, { once: true }) })
      }
    },
  }
}
const take = async (stream) => { const out = []; for await (const chunk of stream) out.push(chunk); return out }
const textIn = (chunks) => chunks.filter(({ type }) => type === 'block-end').filter(({ block }) => block.type === 'text').map(({ block }) => block.text).join('|')
const callIn = (chunks) => chunks.find(({ type, block }) => type === 'block-end' && block.type === 'tool-call')?.block
const why = (chunks) => chunks.at(-1).reason.kind

/** sessions.js over a made-up DSH-NTR; with `drops` it forgets a session whose first prompt ended without anything at all, as the real one does. */
async function world({ agents = [{ id: 'cc', title: 'CC', command: 'npx', args: ['-y', '@agentclientprotocol/claude-agent-acp'], env: { A: '1' }, defaultMode: 'bypassPermissions', mcpServers: [{ name: 'x' }] }, { id: 'cx', title: 'CX', command: 'codex-acp' }], capabilities = { mcpCapabilities: { http: true } }, sessionText, language = () => 'en', drops = false } = {}) {
  const { createSessions } = await module('sessions.js')
  const { createAgentText } = await module('text.js')
  const { TEXT } = await module('constants.js')
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'own-agents-'))
  const defs = new Map(agents.map((agent) => [agent.id, agent]))
  const seen = { prompts: [], chosen: [], removed: [], pending: [], warned: [] }
  const acp = new Map()
  const effort = {}
  const rows = new Map()
  const table = { get: (id) => rows.get(id), put: async (id, value) => { rows.set(id, structuredClone(value)) }, delete: async (id) => rows.delete(id), entries: () => rows.entries() }
  const ntr = {
    all: async () => [...defs.values()], refusal: async (id) => (defs.has(id) ? undefined : TEXT.noAgent),
    copyRefusal: async () => (capabilities.mcpCapabilities.http ? undefined : TEXT.noMcp),
    definition: async (id) => defs.get(id), save: async (definition) => { defs.set(definition.id, definition) }, remove: async (id) => { defs.delete(id); seen.removed.push(id) },
    session: async (id) => (acp.has(id) ? { id: acp.get(id), values: [effort.takes === false ? 'its own' : effort.chosen] } : undefined),
    choose: async (id, choice) => { seen.chosen.push([id, choice]); effort.chosen = choice.effort },
  }
  const answers = []
  async function * stream({ messages, model, sessionId, signal, reasoningEffort }) {
    // DSH knows nothing of the efforts of a copy's model before its agent has told them.
    if (reasoningEffort !== undefined) { yield { type: 'finish', reason: { kind: 'error', failure: { message: `does not support reasoning effort "${reasoningEffort}"`, code: 'UNSUPPORTED_REASONING_EFFORT' } } }; return }
    const words = messages.length === 1 ? messages[0].content.map(({ text }) => text).join('\n') : undefined
    seen.prompts.push({ words, model })
    let empty = !acp.has(sessionId)
    if (empty) acp.set(sessionId, 'acp-' + (acp.size + 1))
    for await (const chunk of answers.shift().read(signal)) {
      if (chunk.type !== 'finish') empty = false
      else if (drops && empty) acp.delete(sessionId)
      yield chunk
    }
  }
  const start = (home = 'h') => {
    let sessions
    const text = createAgentText({ get: () => ({ sessionText }) }, { get: (...args) => sessions.records.get(...args), change: (...args) => sessions.records.change(...args) })
    sessions = createSessions({ table, ntr, text, stream, folderOf: () => folder, image: async () => ({ type: 'image', data: 'AA==', mimeType: 'image/png' }), home, url: () => 'http://127.0.0.1:1/mcp', language, logger: { ...LOGGER, warn: (...args) => { seen.warned.push(format(...args)) } } })
    return sessions
  }
  const answer = (...chunks) => { const s = script(); if (chunks.length > 0) s.end(...chunks); answers.push(s); return s }
  return { start, answer, seen, defs, rows, acp, folder, effort, ntr }
}
const ask = (sessions, messages, more = {}) => take(sessions.turn({ sessionId: 's', model: 'cc', messages: [SYSTEM, ...messages], tools: [TOOL], ...more }))
const conversationIn = (w, sessions) => {
  const copy = [...w.defs.values()].find(({ id }) => id.startsWith('fishball-own-'))
  return sessions.conversationOf(copy.mcpServers[0].headers.Authorization.slice('Bearer '.length))
}
const never = new AbortController().signal

row('01', 'the first prompt carries the role, a later one only the words, a changed role the new text', async () => {
  const w = await world()
  const sessions = w.start()
  w.answer(...say('one'), STOP)
  assert.equal(textIn(await ask(sessions, [user('hello')])), 'one')
  assert.match(w.seen.prompts[0].words, /<fishball-instructions>\nYOUR ROLE\n[^]*hello$/)
  w.answer(...OK)
  await ask(sessions, [user('hello'), said('cc', 'one'), user('more')])
  assert.equal(w.seen.prompts[1].words, 'more')
  w.answer(...OK)
  await take(sessions.turn({ sessionId: 's', model: 'cc', messages: [{ ...SYSTEM, content: [{ type: 'text', text: 'NEW ROLE' }] }, said('cc', 'x'), user('third')] }))
  assert.match(w.seen.prompts[2].words, /replaces="earlier">\nNEW ROLE[^]*third$/)
})

row('02', 'the copy of the definition: program and environment kept, mode and other servers not, nothing written into the folder', async () => {
  const w = await world()
  const sessions = w.start()
  w.answer(...OK)
  await ask(sessions, [user('hello')])
  const copy = [...w.defs.values()].at(-1)
  assert.match(copy.id, /^fishball-own-h-[0-9a-f]{16}$/)
  assert.deepEqual([copy.command, copy.env, copy.defaultMode, copy.cwd, copy.mcpServers.map(({ name }) => name)], ['npx', { A: '1' }, undefined, w.folder, ['fishball']])
  assert.deepEqual(await fs.readdir(w.folder), [])
})

row('03', 'an agent without MCP over HTTP, and one that is gone, end the turn with the reason', async () => {
  const w = await world({ capabilities: { mcpCapabilities: {} } })
  assert.match((await ask(w.start(), [user('hello')])).at(-1).reason.failure.message, /no MCP servers over HTTP/)
  assert.match((await ask(w.start(), [user('hello')], { model: 'nobody' })).at(-1).reason.failure.message, /not set up/)
})

row('04', 'a tool call ends DSH\'s step, its result goes back into the same prompt with what was said meanwhile', async () => {
  const w = await world()
  const sessions = w.start()
  const agent = w.answer()
  const first = ask(sessions, [user('hello')])
  agent.push(...say('looking'))
  await tick(20)
  const conversation = conversationIn(w, sessions)
  const waiting = conversation.wait(conversation.call('board', { a: 1 }), { holdMs: 5_000, gone: never })
  const step = await first
  const call = callIn(step)
  assert.deepEqual([textIn(step), call.name, call.arguments, why(step)], ['looking', 'board', '{"a":1}', 'tool-calls'])
  const second = ask(sessions, [user('hello'), said('cc', ''), { role: 'tool', toolCallId: call.id, content: [{ type: 'text', text: 'RESULT' }, { type: 'image', attachment: {} }] }, user('and this')])
  const given = await waiting
  assert.deepEqual(given.content.map(({ text, type }) => text ?? type), ['RESULT', 'image', 'and this'])
  agent.end(...say('done'), STOP)
  assert.deepEqual([textIn(await second), w.seen.prompts.length], ['done', 1])
})

row('05', 'a card of DSH-NTR is passed over and its prompt read on; a compaction is not shown and brings the role again', async () => {
  const w = await world()
  const sessions = w.start()
  w.answer(...say('a'), { type: 'block-start', index: 1, blockType: 'tool-call' }, STOP)
  w.answer(...say('\n[dsh-ntr] context compaction completed.\n'), ...say('b'), STOP)
  const chunks = await ask(sessions, [user('hello')])
  assert.deepEqual([textIn(chunks), why(chunks), w.seen.prompts.length], ['ab', 'stop', 2])
  assert.equal(w.seen.prompts[1].words, undefined, 'no new words')
  w.answer(...OK)
  await ask(sessions, [user('hello'), said('cc', 'ab'), user('more')])
  assert.match(w.seen.prompts[2].words, /YOUR ROLE/)
  assert.doesNotMatch(w.seen.prompts[2].words, /conversation-so-far/)
})

row('06', 'another agent, and a model of DSH in between, get the conversation; the old copy goes', async () => {
  const w = await world()
  const sessions = w.start()
  w.answer(...OK)
  await ask(sessions, [user('hello')])
  const [old] = [...w.rows.values()].map(({ definition }) => definition)
  w.answer(...OK)
  await ask(sessions, [user('hello'), said('cc', 'hi there'), user('now you')], { model: 'cx' })
  assert.match(w.seen.prompts[1].words, /YOUR ROLE[^]*user: hello\n\nassistant: hi there[^]*now you$/)
  assert.deepEqual(w.seen.removed, [old])
  w.answer(...OK)
  await ask(sessions, [user('hello'), said('m', 'by a model', 'deepseek'), user('back')], { model: 'cx' })
  assert.match(w.seen.prompts[2].words, /assistant: by a model[^]*back$/)
})

row('07', 'a model is chosen once per change; without one again the agent starts anew', async () => {
  const w = await world()
  const sessions = w.start()
  for (const [model, effort] of [['cc@opus', 'high'], ['cc@opus', 'high'], ['cc@haiku', undefined]]) {
    w.answer(...OK)
    await ask(sessions, [said('cc', 'x'), user('y')], { model, reasoningEffort: effort })
  }
  const [{ definition }] = [...w.rows.values()]
  assert.deepEqual(w.seen.chosen, [[definition, { model: definition + '@opus', effort: 'high' }], [definition, { model: definition + '@haiku', effort: undefined }]])
  w.answer(...OK)
  await ask(sessions, [said('cc', 'x'), user('y')])
  assert.notEqual([...w.rows.values()][0].definition, definition)
})

row('08', 'after a restart the same agent session goes on; one that DSH-NTR lost gets everything again', async () => {
  const w = await world()
  w.answer(...OK)
  await ask(w.start(), [user('hello')])
  w.answer(...OK)
  await ask(w.start(), [user('hello'), said('cc', 'hi'), user('two')])
  assert.equal(w.seen.prompts[1].words, 'two')
  w.acp.clear()
  w.answer(...OK)
  await ask(w.start(), [user('hello'), said('cc', 'hi'), user('three')])
  assert.match(w.seen.prompts[2].words, /YOUR ROLE[^]*assistant: hi[^]*three$/)
})

row('09', 'an agent that cannot take its session up again after a restart is given a new one, once', async () => {
  const w = await world()
  w.answer(...OK)
  await ask(w.start(), [user('hello')])
  const broken = { type: 'finish', reason: { kind: 'error', failure: { message: 'no', code: 'session_init_failed' } } }
  w.answer(broken)
  w.answer(...say('here'), STOP)
  assert.equal(textIn(await ask(w.start(), [user('hello'), said('cc', 'hi'), user('two')])), 'here')
  w.answer(broken)
  w.answer(broken)
  assert.equal(why(await ask(w.start(), [user('hello'), said('cc', 'hi'), user('two')])), 'error')
})

row('10', 'a call held too long is asked for again; one the agent gave up on comes as a further prompt', async () => {
  const w = await world()
  const sessions = w.start()
  const agent = w.answer()
  const first = ask(sessions, [user('hello')])
  await tick(20)
  const conversation = conversationIn(w, sessions)
  const id = conversation.call('board', {})
  assert.match((await conversation.wait(id, { holdMs: 1, gone: never })).content[0].text, new RegExp(`Still running.*${id}`))
  const call = callIn(await first)
  const later = conversation.wait(id, { holdMs: 5_000, gone: never })
  w.answer(...say('after all'), STOP)
  const gone = conversation.wait(id, { holdMs: 5_000, gone: AbortSignal.abort() })
  const second = ask(sessions, [said('cc', ''), { role: 'tool', toolCallId: call.id, content: [{ type: 'text', text: 'R1' }] }])
  assert.equal((await later).content[0].text, 'R1')
  await gone
  assert.equal((await conversation.wait(id, { holdMs: 1, gone: never })).isError, true, 'a result is given once')

  const lost = conversation.call('board', {})
  const next = callIn(await second)
  assert.equal(next.id, lost)
  const third = ask(sessions, [said('cc', ''), { role: 'tool', toolCallId: lost, content: [{ type: 'text', text: 'R2' }] }])
  agent.end(STOP)
  assert.equal(textIn(await third), 'after all')
  assert.match(w.seen.prompts.at(-1).words, /<result tool="board"[^]*R2/)
})

row('11', 'a stop ends the prompt and every waiting call; the next message works', async () => {
  const w = await world()
  const sessions = w.start()
  w.answer()
  const controller = new AbortController()
  const first = ask(sessions, [user('hello')], { signal: controller.signal })
  await tick(20)
  controller.abort()
  assert.equal(why(await first), 'aborted')
  w.answer(...say('fine'), STOP)
  assert.equal(textIn(await ask(sessions, [user('hello'), user('again')])), 'fine')
})

row('12', 'the tools server: no token, a foreign tool, its own two tools, a change of the list', async () => {
  const { openToolsServer } = await module('tools-server.js')
  const { createConversation } = await module('conversation.js')
  const conversation = createConversation({ prompt: async function * () {}, instructions: async () => 'WHOLE', taken: async () => {}, compacted: async () => {} })
  conversation.offer([TOOL])
  const server = await openToolsServer((token) => (token === 't' ? conversation : undefined))
  const headers = { authorization: 'Bearer t' }
  const rpc = async (method, params, more = {}) => (await fetch(server.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), ...more })).json()
  try {
    for (const authorization of ['', 'Bearer', 'Bearer x']) assert.equal((await fetch(server.url, { method: 'POST', headers: { authorization }, body: '{}' })).status, 401)
    assert.equal((await fetch(server.url, { method: 'POST', headers, body: 'no json' })).status, 400)
    assert.equal((await rpc('initialize', {})).result.capabilities.tools.listChanged, true)
    assert.deepEqual((await rpc('tools/list')).result.tools.map(({ name }) => name), ['board', 'fishball_instructions', 'fishball_wait'])
    assert.equal((await rpc('tools/call', { name: 'fishball_instructions' })).result.content[0].text, 'WHOLE')
    assert.equal((await rpc('tools/call', { name: 'bash' })).result.isError, true)
    assert.equal((await rpc('tools/call', { name: 'board' })).result.isError, true, 'no turn runs')
    assert.equal((await rpc('constructor')).error.code, -32601)
    const events = (await fetch(server.url, { headers })).body.getReader()
    conversation.offer([TOOL])
    conversation.offer([])
    assert.match(new TextDecoder().decode((await events.read()).value), /tools\/list_changed/)
    await events.cancel()
  } finally { server.close() }
})

row('13', 'permissions: a Fishball tool by its whole name passes, however the agent writes it or when it gives only the call\'s id; everything else and every question does not', async () => {
  const { watchPermissions } = await module('permissions.js')
  const options = [{ optionId: 'always', kind: 'allow_always' }, { optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }]
  const requests = [['mcp__fishball__board'], ['mcp__fishball__board; rm -rf /'], ['mcp__fishball__other'], ['Bash'], ['x', 'mcp__fishball__board'], ['mcp__fishball__board', undefined, 'question'], ['Bash', undefined, undefined, 'someone-else'],
    ['mcp_fishball_board'], ['fishball.board'], ['mcp_other_board'], ['mcp_fishball_board_x'], ['notfishball_board'], ['board'],
    ['fishball: board'], ['execute', undefined, undefined, 'c', 'ours'], ['execute', undefined, undefined, 'c', 'command'], ['execute', undefined, undefined, 'c', 'unknown']]
    .map(([toolName, title, askKind, dshSessionId = 'c', toolCallId], i) => ({ requestId: String(i), dshSessionId, toolName, toolCall: { title, toolCallId }, askKind, options }))
  const given = []
  const stop = watchPermissions({
    everyMs: 1, logger: LOGGER, running: () => new Map(given.length === 0 ? [['c', ['board']]] : []),
    ntr: { announced: async (_session, id) => ({ ours: 'fishball: board', command: 'rm -rf /' })[id], pending: async () => ({ permissions: requests, elicitations: [{ requestId: 'e', dshSessionId: 'c' }] }), answer: async (id, option) => { given.push([id, option]) }, decline: async (id, action) => { given.push([id, action]) } },
  })
  while (given.length < 17) await tick()
  stop()
  assert.deepEqual(given.sort(), [['0', 'yes'], ['1', 'no'], ['2', 'no'], ['3', 'no'], ['4', 'yes'], ['5', 'no'], ['7', 'yes'], ['8', 'yes'], ['9', 'no'], ['10', 'no'], ['11', 'no'], ['12', 'no'], ['13', 'yes'], ['14', 'yes'], ['15', 'no'], ['16', 'no'], ['e', 'cancel']].sort())
})

row('14', 'at the start copies without a session go, those of another Fishball stay', async () => {
  const w = await world()
  const sessions = w.start()
  w.answer(...OK)
  await ask(sessions, [user('hello')])
  const [{ definition }] = [...w.rows.values()]
  for (const id of ['fishball-own-h-old', 'fishball-own-other-1']) w.defs.set(id, { id })
  await w.start().tidy(() => false)
  assert.deepEqual([...w.defs.keys()].sort(), ['cc', 'cx', definition, 'fishball-own-other-1'].sort())
  await w.start().tidy(() => true)
  assert.equal(w.rows.size, 0)
})

row('15', 'the model lists: every agent and its models whatever it is called, without Fishball\'s own copies', async () => {
  const { createAdapter } = await module('adapter.js')
  const { createNtr } = await module('ntr.js')
  const list = [{ id: 'cc', title: 'CC', command: 'npx' }, { id: 'a', title: 'A', command: 'agy', args: ['acp'] }, { id: 'fishball-own-h-1', command: 'npx' }]
  const catalog = { variants: [] }
  const answers = { 'agents/list': { agents: list }, 'agent/catalog': catalog, 'agent/probe-models': {} }
  const original = globalThis.fetch
  const sent = []
  const asked = []
  let provider
  globalThis.fetch = async (url, { headers, body }) => {
    sent.push(provider.authenticate({ headers }))
    const { method } = JSON.parse(body)
    asked.push(method)
    if (method === 'agent/probe-models' && asked.filter((name) => name === method).length === 3) catalog.variants = [{ id: 'cc@opus', name: 'Opus' }]
    return new Response(JSON.stringify({ result: { ok: true, value: answers[method] } }))
  }
  try {
    const ntr = createNtr({ 'connection:authentication': { register: (value) => { provider = value } }, connection: { browserPeer: 'owner' }, webServer: { port: 1 } })
    const make = () => createAdapter({ ntr, language: () => 'zh', llm: { resolveModelInfo: async () => ({ name: 'n' }) } })
    const adapter = make()
    for (const _ of [1, 2]) assert.deepEqual((await adapter.listModels()).map(({ name }) => name), ['CC', 'A'], 'an agent that tells no models')
    assert.equal(asked.filter((method) => method === 'agent/probe-models').length, 2, 'each asked once')
    await make().listModels()
    assert.deepEqual((await adapter.listModels()).map(({ name }) => name), ['CC', 'CC · Opus', 'A', 'A · Opus'])
    assert.equal(adapter.providerInfo().name, '外部智能体 (beta)')
    assert.equal((await adapter.resolveModel('p', 'cc@opus')).context.contextWindow, 1_000_000)
    await assert.rejects(adapter.resolveModel('p', 'fishball-own-h-1'))
    assert.ok(sent.every((peer) => peer === 'owner'))
    for (const headers of [{}, { 'x-fishball-own-agents': 'x' }, new Headers()]) assert.equal(provider.authenticate({ headers }), undefined)
  } finally { globalThis.fetch = original }
})

row('15', 'a request without a session and without tools is one answer of the agent, its instructions first; one with tools or for another purpose is refused', async () => {
  const { createAdapter } = await module('adapter.js')
  const asked = []
  const oneShot = { async * stream({ signal, ...request }) { asked.push({ ...request, aborted: signal.aborted }); yield { type: 'text-delta', text: 'next' }; yield STOP } }
  const sessions = { turn: () => { throw new Error('no session may start') } }
  const adapter = createAdapter({ ntr: { refusal: async () => undefined, all: async () => [], catalog: async () => ({ variants: [], probed: true }) }, sessions, language: () => 'en', llm: { resolveModelInfo: async () => ({ name: 'n' }) }, oneShot })
  const { stream } = await adapter.prepareCall('fishball-agents', 'cc@opus')
  const options = { model: 'cc@opus', system: 'RULES', messages: [user('DATA')], signal: never }
  const chunks = await take(stream(options))
  assert.deepEqual([textIn(chunks), why(chunks)], ['next', 'stop'])
  assert.deepEqual(asked, [{ agentId: 'cc', model: 'opus', system: 'RULES', content: [{ type: 'text', text: 'user: DATA' }], aborted: false }])
  for (const more of [{ tools: [TOOL] }, { purpose: 'title' }, { purpose: 'title', sessionId: 's' }]) assert.equal(why(await take(stream({ ...options, ...more }))), 'error', JSON.stringify(Object.keys(more)))
  assert.equal(asked.length, 1)
})

/** ntr.js over a made-up DSH-NTR, whose list tells an agent's capabilities only while its program runs (`running`). */
async function reporting(agents, { drops = [] } = {}) {
  const { createNtr } = await module('ntr.js')
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'own-agents-ntr-'))
  const file = path.join(folder, 'agents.json')
  const running = new Map()
  const defs = new Map(agents.map((agent) => [agent.id, agent]))
  const write = () => fs.writeFile(file, JSON.stringify({ agents: [...defs.values()] }))
  await write()
  /** What DSH-NTR waits for before its next lists of agents, one function for each. */
  const before = []
  const answers = {
    'agents/list': async () => { await before.shift()?.(); return { agents: [...defs.values()].map(({ id, command }) => ({ id, command, state: 'stopped', ...running.get(id) })) } },
    async 'agent/save'({ saveMode, ...definition }) {
      if (drops.includes(definition.command)) delete definition.mcpServers
      defs.set(definition.id, definition)
      await write()
      running.set(definition.id, { state: 'starting' })
      const { reports } = agents.find(({ command }) => command === definition.command)
      setTimeout(() => running.set(definition.id, { state: 'ready', agentCapabilities: reports }), 80)
      setTimeout(() => running.delete(definition.id), 600)
      return {}
    },
    async 'agent/delete'({ agentId }) { defs.delete(agentId); await write(); return {} },
    'sessions/list': () => ({ sessions: [] }), 'pending/list': () => ({ permissions: [], elicitations: [] }), 'session/chat-model-set': () => ({}),
    'agent/catalog': () => ({ variants: [], probed: true }),
  }
  const real = [globalThis.fetch, process.env.DSH_NTR_STATE_DIR]
  globalThis.fetch = async (url, { body }) => { const { method, payload } = JSON.parse(body); return new Response(JSON.stringify({ result: { ok: true, value: await answers[method](payload) } })) }
  process.env.DSH_NTR_STATE_DIR = folder
  const start = () => createNtr({ 'connection:authentication': { register() {} }, connection: {}, webServer: { port: 1 } }, { logger: LOGGER })
  const ids = async (ntr) => (await ntr.agents()).map(({ id }) => id)
  const copy = async (ntr, agent) => {
    const id = 'fishball-own-h-' + agent
    await ntr.save({ id, command: defs.get(agent).command, mcpServers: [{ name: 'fishball' }] })
    return ntr.copyRefusal(id, agent)
  }
  return { start, ids, copy, running, defs, file, before, close() { [globalThis.fetch] = real; if (real[1] === undefined) delete process.env.DSH_NTR_STATE_DIR; else process.env.DSH_NTR_STATE_DIR = real[1] } }
}
const HTTP = { mcpCapabilities: { http: true } }
row('23', 'an agent is offered by what it reports, whatever it is called: one nobody knows, one that told nothing yet, one without MCP over HTTP, and that one once it can', async (t) => {
  const w = await reporting([{ id: 'new', command: 'made-up', reports: HTTP }, { id: 'none', command: 'doubao', reports: { loadSession: true } }])
  t.after(w.close)
  const ntr = w.start()
  t.after(ntr.close)
  assert.deepEqual(await w.ids(ntr), ['new', 'none'], 'nothing told yet')
  assert.equal(await w.copy(ntr, 'new'), undefined)
  assert.match(await w.copy(ntr, 'none'), /no MCP servers over HTTP/)
  assert.deepEqual(await w.ids(ntr), ['new'])
  assert.match(await ntr.refusal('none'), /no MCP servers over HTTP/)
  assert.match(await ntr.refusal('nobody'), /not set up/)
  w.running.set('none', { state: 'ready', agentCapabilities: HTTP })
  assert.deepEqual(await w.ids(ntr), ['new', 'none'], 'a later version that can')
  w.running.delete('none')
  assert.equal(await ntr.refusal('none'), undefined, 'kept after its program is gone')
})
row('24', 'an agent from whose definition DSH-NTR takes the servers cannot run a session; a new start of DSH asks again', async (t) => {
  const w = await reporting([{ id: 'x', command: 'x-cli', reports: HTTP }], { drops: ['x-cli'] })
  t.after(w.close)
  const ntr = w.start()
  t.after(ntr.close)
  assert.match(await w.copy(ntr, 'x'), /no MCP servers over HTTP/)
  assert.deepEqual(await w.ids(ntr), [])
  const again = w.start()
  t.after(again.close)
  assert.deepEqual(await w.ids(again), ['x'])
})

/** The main row's text module for the session `s`, with parts the case changes. */
function presetsText(parts) {
  const told = { calls: [] }
  return { parts, told,
    knows: (id) => id === 's',
    of: async () => ({ text: Object.values(parts).join('|') }),
    async pending(_id, { agentSession }) {
      if (parts.broken !== undefined) throw new Error('PRESET.md')
      if (told.agentSession !== agentSession) return { kind: 'full', text: Object.values(parts).join('|'), mark: { ...parts } }
      const changed = Object.keys(parts).filter((name) => told.mark[name] !== parts[name])
      return { kind: changed.length === 0 ? 'none' : 'changed', text: changed.map((name) => parts[name]).join('|'), mark: { ...parts } }
    },
    async delivered(_id, given) { Object.assign(told, given) },
    async compacted(_id, given) { told.calls.push(given.agentSession === told.agentSession); told.agentSession = undefined },
    async forget() {},
  }
}
row('18', 'a session of Fishball gets the text with its presets, not DSH\'s request text: whole, then the changed part, whole after a compaction; one the module does not know keeps the request\'s', async () => {
  const text = presetsText({ fishball: 'ROLE', general: 'WISH' })
  const w = await world({ sessionText: text })
  const sessions = w.start()
  w.answer(...OK)
  await ask(sessions, [user('one')])
  assert.match(w.seen.prompts[0].words, /<fishball-instructions>\nROLE\|WISH\n/)
  assert.equal(w.seen.prompts[0].words.includes('YOUR ROLE'), false)
  w.answer(...say('\n[dsh-ntr] context compaction completed.\n'), STOP)
  text.parts.general = 'NEW WISH'
  await ask(sessions, [user('one'), said('cc', 'x'), user('two')])
  assert.match(w.seen.prompts[1].words, /replaces="earlier">\nNEW WISH\n[^]*two$/)
  assert.deepEqual(text.told.calls, [true])
  w.answer(...OK)
  await ask(sessions, [user('one'), said('cc', 'x'), user('three')])
  assert.match(w.seen.prompts[2].words, /<fishball-instructions>\nROLE\|NEW WISH\n/)
  w.answer(...OK)
  await ask(sessions, [user('check')], { sessionId: 'fishball-check-1' })
  assert.match(w.seen.prompts[3].words, /YOUR ROLE/)
})
row('19', 'a preset that cannot be read fails the turn with its reason, and the agent is not asked', async () => {
  const w = await world({ sessionText: presetsText({ broken: '' }) })
  const chunks = await ask(w.start(), [user('one')])
  assert.deepEqual([why(chunks), w.seen.prompts.length], ['error', 0])
  assert.match(chunks.at(-1).reason.failure.message, /PRESET\.md$/)
})

// A Fishball that an instance runs has a private home; the agents get the owner's (owner.js).
const account = () => ({ homedir: '/home/me', username: 'me', shell: '/bin/zsh' })
row('20', 'the owner\'s variables: home, name, shell and the folders under the home, for each system, and nothing else; none where the system does not tell', async () => {
  const { ownersEnvironment } = await module('owner.js')
  const unix = ownersEnvironment({ account, platform: 'darwin' })
  assert.deepEqual(unix, {
    HOME: '/home/me', USERPROFILE: '/home/me', USER: 'me', LOGNAME: 'me', USERNAME: 'me', SHELL: '/bin/zsh', APPDATA: '/home/me/.config', LOCALAPPDATA: '/home/me/.local/share',
    XDG_CONFIG_HOME: '/home/me/.config', XDG_CACHE_HOME: '/home/me/.cache', XDG_DATA_HOME: '/home/me/.local/share', XDG_STATE_HOME: '/home/me/.local/state',
  })
  const windows = ownersEnvironment({ account: () => ({ homedir: 'C:\\Users\\me', username: 'me', shell: null }), platform: 'win32' })
  assert.deepEqual([windows.USERPROFILE, windows.APPDATA, windows.LOCALAPPDATA, windows.SHELL], ['C:\\Users\\me', 'C:\\Users\\me\\AppData\\Roaming', 'C:\\Users\\me\\AppData\\Local', undefined])
  assert.deepEqual(ownersEnvironment({ account: () => { throw new Error('no such user') } }), {})
})
row('21', 'every definition gets the owner\'s variables, one added later too, what the owner set stands, and a save that failed is tried again', async (t) => {
  const { keepOwner } = await module('owner.js')
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'own-agents-owner-'))
  const file = path.join(folder, 'agents.json')
  const read = async () => JSON.parse(await fs.readFile(file, 'utf8'))
  const write = (agents) => fs.writeFile(file, JSON.stringify(agents))
  await write([{ id: 'cc', args: ['x'] }, { id: 'cx', env: { HOME: '/else', KEY: 'k' } }])
  let refuse = true
  const save = async (definition) => {
    if (refuse) { refuse = false; throw new Error('not up yet') }
    await write((await read()).map((one) => (one.id === definition.id ? definition : one)))
  }
  const kept = keepOwner({ definitions: read, save, file, owner: () => ({ HOME: '/home/me', USER: 'me' }), everyMs: 20, logger: LOGGER })
  t.after(kept.close)
  await kept.settled()
  await kept.settled()
  assert.deepEqual(await read(), [{ id: 'cc', args: ['x'], env: { HOME: '/home/me', USER: 'me' } }, { id: 'cx', env: { HOME: '/else', USER: 'me', KEY: 'k' } }])
  await write([...await read(), { id: 'new' }])
  while ((await read()).at(-1).env === undefined) await tick(20)
  assert.deepEqual((await read()).at(-1), { id: 'new', env: { HOME: '/home/me', USER: 'me' } })
})
row('22', 'nothing is written while no instance is known; once it is, every definition gets the variables, and so does one added after that', async (t) => {
  const { keepOwner } = await module('owner.js')
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'own-agents-owner-')), 'agents.json')
  const read = async () => JSON.parse(await fs.readFile(file, 'utf8'))
  const write = (agents) => fs.writeFile(file, JSON.stringify(agents))
  await write([{ id: 'cc' }])
  let saves = 0
  let owner
  const save = async (definition) => { saves += 1; await write((await read()).map((one) => (one.id === definition.id ? definition : one))) }
  const kept = keepOwner({ definitions: read, save, file, owner: () => owner, everyMs: 20, logger: LOGGER })
  t.after(kept.close)
  await write([{ id: 'cc' }, { id: 'early' }])
  await tick(100)
  await kept.settled()
  assert.equal(saves, 0)
  owner = { HOME: '/home/me' }
  await kept.look()
  assert.deepEqual((await read()).map(({ env }) => env?.HOME), ['/home/me', '/home/me'])
  await write([...await read(), { id: 'late' }])
  while ((await read()).at(-1).env === undefined) await tick(20)
  assert.equal(saves, 3)
})

// The plugin in Fishball's own DSH: its state, the version a press puts in, and how an installation ends (plugin.js).
const WANTED = '0.9.2'
async function ownDsh({ bundle, running = false, dshVersion = '0.4.0-rc.2', outcome = { application: 'applied' }, agents = async () => [{ id: 'codex', title: 'Codex' }], ntr = { found: async () => [] } } = {}) {
  const { createPlugin, registerPluginRoutes } = await module('plugin.js')
  const asked = []
  const routes = new Map()
  const manager = {
    listBundles: async () => (bundle === undefined ? [{ name: 'dsh-ntr', installed: false }] : [{ name: 'dsh-ntr', installed: true, enabled: true, ...bundle }]),
    async installBundle(...args) { asked.push(['install', ...args]); return outcome },
    async updateBundle(...args) { asked.push(['update', ...args]); return { result: outcome } },
  }
  const ctx = { get: (name) => ({ pluginManager: manager, ...(running ? { ntrLlm: {} } : {}) })[name], connection: { fetch: { register: (route) => { routes.set(route.path, route); return async () => {} } } } }
  return { asked, ctx, routes, manager, registerPluginRoutes, plugin: createPlugin(ctx, { ntr: () => (running ? { agents, ...ntr } : undefined), dshVersion, logger: LOGGER }) }
}
const CODEX = [{ agent: 'codex', name: 'Codex' }]
for (const [part, given, expected, asks] of [
  ['not there', {}, { state: 'not-installed', offered: WANTED }, [['install', `dsh-ntr@${WANTED}`, { saveExact: true, expected: { name: 'dsh-ntr', version: WANTED } }]]],
  ['a DSH nobody tested it with', { dshVersion: '9.9.9' }, { state: 'not-installed' }, []],
  ['switched off', { bundle: { version: WANTED, enabled: false } }, { state: 'off', version: WANTED }, []],
  ['the tested one', { bundle: { version: WANTED }, running: true }, { state: 'ready', version: WANTED, agents: CODEX, choices: [] }, []],
  ['a newer one', { bundle: { version: '0.10.0' }, running: true }, { state: 'untested', version: '0.10.0', agents: CODEX, choices: [] }, []],
  ['an older one', { bundle: { version: '0.9.1' }, running: true }, { state: 'untested', version: '0.9.1', offered: WANTED, agents: CODEX, choices: [] }, [['update', 'dsh-ntr', WANTED]]],
  ['one that answers otherwise', { bundle: { version: WANTED }, running: true, agents: async () => { throw new Error('no such method') } }, { state: 'unsupported', version: WANTED }, []],
]) {
  row('16', `the plugin, ${part}: ${expected.state}, and what two presses install`, async () => {
    const { plugin, asked } = await ownDsh(given)
    assert.deepEqual(await plugin.list(), { ok: true, agents: [], ...expected })
    const [first] = await Promise.all([plugin.install(), plugin.install()])
    assert.equal(first.state === 'installing', asks.length > 0)
    await tick()
    assert.deepEqual(asked, asks)
  })
}
for (const [outcome, problem] of [
  [{ application: 'applied' }, undefined], [{ application: 'restart-required' }, 'restart-required'], [{ application: 'failed', error: { code: 'operation-error' } }, 'failed'],
  [{ application: 'failed', packageResult: { kind: 'pnpm-missing' } }, 'no-pnpm'], [{ application: 'failed', packageResult: { kind: 'network' } }, 'network'],
]) {
  row('17', `an installation that ends ${JSON.stringify(outcome)}: ${problem}, and it can be pressed again`, async () => {
    const { plugin } = await ownDsh({ outcome })
    await plugin.install()
    await tick()
    const { problem: found, offered } = await plugin.list()
    assert.deepEqual([found, offered], [problem, WANTED])
  })
}

/** DSH-NTR's agents behind `connect`: `found` is what its detection has, `models` and `refusals` decide how an agent's start ends. */
function agentsToConnect(found, { models = async () => {}, refusals = {}, add = async () => {} } = {}) {
  const entries = found.map((entry) => ({ added: false, definition: { command: entry.id }, name: entry.id.toUpperCase(), ...entry }))
  const calls = []
  return { calls, ntr: {
    agents: async () => entries.filter(({ added }) => added).map(({ id, name }) => ({ id, title: name })),
    found: async () => structuredClone(entries),
    async add(entry) { calls.push(['add', entry.id]); await add(entry); entries.find(({ id }) => id === entry.id).added = true },
    async toldModels(id, { fresh }) { calls.push(['toldModels', id, fresh]); await models(id) },
    refusal: async (id) => refusals[id],
  } }
}
const THERE = Object.freeze({ bundle: { version: WANTED }, running: true })
const stateOf = ({ choices }, agent = 'a') => choices.find((choice) => choice.agent === agent)?.state
/** The choice's state once its connecting is over. */
async function ended(plugin, agent = 'a') {
  while (stateOf(await plugin.list(), agent) === 'connecting') await tick()
  return stateOf(await plugin.list(), agent)
}
/** Fails a moment later, as a program that is started does. */
const failing = (message) => async () => { await tick(); throw new Error(message) }

row('25', 'the choices: an agent that is not added has no state, an added one is connected without a press', async () => {
  const { ntr, calls } = agentsToConnect([{ id: 'a', name: '<b>A</b>' }, { id: 'b', added: true }])
  const { plugin } = await ownDsh({ ...THERE, ntr })
  assert.deepEqual((await plugin.list()).choices, [{ agent: 'a', name: '<b>A</b>' }, { agent: 'b', name: 'B', state: 'connected' }])
  assert.deepEqual(calls, [], 'a look starts nothing')
})
row('36', 'an agent that is not on this computer is told as missing, and a connect for it starts nothing', async () => {
  const { ntr, calls } = agentsToConnect([{ id: 'a', missing: true }])
  const { plugin } = await ownDsh({ ...THERE, ntr })
  assert.equal(stateOf(await plugin.connect('a')), 'missing')
  await tick()
  assert.deepEqual([stateOf(await plugin.list()), calls], ['missing', []])
})
row('26', 'the detection fails: the list still has the agents, and no choice', async () => {
  const { plugin } = await ownDsh({ ...THERE, ntr: { found: failing('no such method') } })
  assert.deepEqual(await plugin.list(), { ok: true, state: 'ready', version: WANTED, agents: CODEX, choices: [] })
})
for (const [part, given, agent] of [['DSH-NTR is not there', {}, 'a'], ['DSH-NTR is off', { bundle: { version: WANTED, enabled: false } }, 'a'], ['nobody has the id', THERE, 'nobody'], ['no id', THERE, undefined]]) {
  row('27', `connect while ${part}: nothing starts, and the answer is the list`, async () => {
    const { ntr, calls } = agentsToConnect([{ id: 'a' }])
    const { plugin } = await ownDsh({ ...given, ntr })
    const before = await plugin.list()
    assert.equal('choices' in before, given === THERE)
    assert.deepEqual(await plugin.connect(agent), before)
    await tick()
    assert.deepEqual([await plugin.list(), calls], [before, []])
  })
}
for (const [part, options, expected] of [
  ['told its models', {}, 'connected'], ['is refused', { refusals: { a: 'no MCP' } }, 'unsupported'],
  ['asks for a sign-in', { models: failing('Authentication required: run login') }, 'signed-out'],
  ['names the sign-in later in its error', { models: failing('exit 1: Authentication required') }, 'silent'],
  ['fails', { models: failing('spawn ENOENT') }, 'silent'], ['cannot be added', { add: failing('disk full') }, 'silent'],
]) {
  row('28', `an agent that ${part}: connecting, then ${expected}`, async () => {
    const { ntr, calls } = agentsToConnect([{ id: 'a' }, { id: 'b' }], options)
    const { plugin } = await ownDsh({ ...THERE, ntr })
    assert.equal(stateOf(await plugin.connect('a')), 'connecting')
    assert.equal(await ended(plugin), expected)
    assert.equal(stateOf(await plugin.list(), 'b'), undefined, 'the other one')
    assert.deepEqual(calls, [['add', 'a'], ...(options.add === undefined ? [['toldModels', 'a', true]] : [])])
  })
}
row('29', 'a second press while it connects starts nothing; after a failure a press saves it again, which starts it anew, and waits for its own answer', async () => {
  let end
  const { ntr, calls } = agentsToConnect([{ id: 'a' }], { models: () => new Promise((resolve, reject) => { end = { resolve, reject } }) })
  const { plugin } = await ownDsh({ ...THERE, ntr })
  await Promise.all([plugin.connect('a'), plugin.connect('a')])
  assert.equal(stateOf(await plugin.connect('a')), 'connecting')
  while (end === undefined) await tick()
  assert.deepEqual(calls, [['add', 'a'], ['toldModels', 'a', true]])
  end.reject(new Error('Authentication required'))
  assert.equal(await ended(plugin), 'signed-out')
  end = undefined
  assert.equal(stateOf(await plugin.connect('a')), 'connecting')
  while (end === undefined) await tick()
  end.resolve()
  assert.equal(await ended(plugin), 'connected')
  assert.deepEqual(calls.slice(2), [['add', 'a'], ['toldModels', 'a', false]])
})
row('30', 'the routes are those the page asks (ui/tests/external-agents.test.mjs, EXT-AGENTS-OWN-EP)', async () => {
  const { PLUGIN } = await module('constants.js')
  assert.deepEqual({ ...PLUGIN.route }, { list: '/api/fishball/own-agents', install: '/api/fishball/own-agents/install', connect: '/api/fishball/own-agents/connect' })
})
for (const [part, body, connects] of [['its agent', '{"agent":"a"}', true], ['a broken body', '{"agent":', false], ['no body', undefined, false], ['null', 'null', false]]) {
  row('30', `the route for connect, ${part}: ${connects ? 'it connects' : 'like no id'}`, async () => {
    const { PLUGIN } = await module('constants.js')
    const { ntr, calls } = agentsToConnect([{ id: 'a' }])
    const { plugin, ctx, routes, registerPluginRoutes } = await ownDsh({ ...THERE, ntr })
    registerPluginRoutes(ctx, plugin, LOGGER)
    const { fetch: answer } = routes.get(PLUGIN.route.connect)
    const response = await answer(new Request('http://127.0.0.1' + PLUGIN.route.connect, { method: 'POST', body }))
    const told = await response.json()
    assert.deepEqual([response.status, told.ok, stateOf(told)], [200, true, connects ? 'connecting' : undefined])
    await ended(plugin)
    assert.equal(calls.length > 0, connects)
  })
}

/** ntr.js over made-up answers of DSH-NTR, one function of the payload for each RPC; what it throws is the RPC's error. `sent` holds [method, payload]. */
async function answering(t, answers, options = {}) {
  const { createNtr } = await module('ntr.js')
  const sent = []
  const before = [globalThis.fetch, process.env.DSH_NTR_STATE_DIR]
  process.env.DSH_NTR_STATE_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'own-agents-found-'))
  globalThis.fetch = async (_url, { body }) => {
    const { method, payload } = JSON.parse(body)
    sent.push([method, payload])
    const result = await (async () => ({ ok: true, value: await ({ 'agents/list': () => ({ agents: [] }), ...answers })[method](payload) }))().catch(({ message }) => ({ ok: false, error: { message } }))
    return new Response(JSON.stringify({ result }))
  }
  const ntr = createNtr({ 'connection:authentication': { register() {} }, connection: {}, webServer: { port: 1 } }, { logger: LOGGER, ...options })
  t.after(() => {
    ntr.close()
    globalThis.fetch = before[0]
    if (before[1] === undefined) delete process.env.DSH_NTR_STATE_DIR
    else process.env.DSH_NTR_STATE_DIR = before[1]
  })
  return { ntr, sent }
}
const detected = (id, more = {}) => ({ id, name: id.toUpperCase(), detected: true, defaultCommand: id + '-cli', defaultArgs: ['acp'], ...more })
row('31', 'the agents found: all that DSH-NTR knows, and which of them are neither on this computer nor set up, by the owner\'s own name, without Fishball\'s copies and without a key', async (t) => {
  const currentConfig = { title: 'Mine', command: 'x', args: [], env: { KEY: 'fbtest-secret' } }
  const { ntr } = await answering(t, { 'agents/detect': () => ({ agents: [detected('a'), detected('gone', { detected: false }), detected('b', { detected: false, currentConfig }), detected('c', { currentConfig: { ...currentConfig, title: undefined } }), detected('fishball-own-h-1', { currentConfig })] }) })
  const found = await ntr.found()
  assert.deepEqual(found.map(({ id, name, added, missing }) => [id, name, added, missing]), [['a', 'A', false, false], ['gone', 'GONE', false, true], ['b', 'Mine', true, false], ['c', 'C', true, false]])
  assert.equal(JSON.stringify(found).includes('fbtest-secret'), false)
})
for (const [part, owner, defaultEnv, env] of [
  ['no variables', undefined, undefined, {}], ['its own', undefined, { KEY: 'k' }, { KEY: 'k' }],
  ['the owner\'s under its own', () => ({ HOME: '/home/me', USER: 'me' }), { HOME: '/else', KEY: 'k' }, { HOME: '/else', USER: 'me', KEY: 'k' }],
]) {
  row('32', `an agent is added with its program and ${part}`, async (t) => {
    const { ntr, sent } = await answering(t, { 'agents/detect': () => ({ agents: [detected('a', { defaultEnv })] }), 'agent/save': () => ({}) }, owner === undefined ? {} : { owner })
    await ntr.add((await ntr.found())[0])
    const saves = sent.filter(([method]) => method === 'agent/save').map(([, payload]) => payload)
    assert.deepEqual(saves.map(({ id, title, command, args, env: given = {} }) => ({ id, title, command, args, env: given })), [{ id: 'a', title: 'A', command: 'a-cli', args: ['acp'], env }])
  })
}
row('35', 'an agent that is there is saved as it stands, with all its owner set, and not as it would begin', async (t) => {
  const mine = { id: 'a', title: 'Mine', command: 'my-a', args: ['x'], env: { KEY: 'k' }, cwd: '/w' }
  const { ntr, sent } = await answering(t, { 'agents/detect': () => ({ agents: [detected('a', { currentConfig: mine })] }), 'agent/save': () => ({}) })
  await fs.writeFile(path.join(process.env.DSH_NTR_STATE_DIR, 'agents.json'), JSON.stringify({ agents: [mine] }))
  await ntr.add((await ntr.found())[0])
  assert.deepEqual(sent.filter(([method]) => method === 'agent/save').map(([, payload]) => payload), [{ ...mine, saveMode: 'direct' }])
})
for (const fresh of [true, false]) {
  row('33', `an agent's models, ${fresh ? 'just added: there as soon as the catalog has one, while the question still runs' : 'added before: only once the question is answered'}`, async (t) => {
    let answer
    let variants = []
    const { ntr, sent } = await answering(t, { 'agent/catalog': () => ({ variants }), 'agent/probe-models': () => new Promise((resolve) => { answer = resolve }) })
    let over = false
    const told = ntr.toldModels('a', { fresh }).then(() => { over = true })
    await tick(150)
    assert.equal(over, false, 'nothing told yet')
    variants = [{ id: 'a@m', name: 'M' }]
    if (fresh) await told
    else {
      await tick(600)
      assert.equal(over, false, 'the question still runs')
    }
    answer?.({})
    await told
    assert.ok(sent.filter(([method]) => method !== 'agents/list').every(([, { agentId }]) => agentId === 'a'))
  })
  row('34', `an agent that cannot start, ${fresh ? 'just added' : 'added before'}: rejected with its own error`, async (t) => {
    const { ntr } = await answering(t, { 'agent/catalog': () => ({ variants: [] }), 'agent/probe-models': failing('Authentication required') })
    await assert.rejects(ntr.toldModels('a', { fresh }), /^Error: Authentication required/)
  })
}

const BROKEN = { type: 'finish', reason: { kind: 'error', failure: { message: 'limit reached', code: 'acp_error' } } }
const copiesOf = (w) => [...w.defs.keys()].filter((id) => id.startsWith('fishball-own-'))
row('37', 'an effort reaches the agent in every turn that names another one, the first one too, and DSH is not asked to judge it', async () => {
  const w = await world()
  const sessions = w.start()
  const log = [user('hello')]
  for (const effort of ['default', 'high', 'high', 'low']) {
    w.answer(...say('one'), STOP)
    assert.equal(why(await ask(sessions, log, { model: 'cc@opus', reasoningEffort: effort })), 'stop', effort)
    log.push({ ...said('cc@opus', 'one'), id: 'a' + log.length }, user('more'))
  }
  assert.deepEqual(w.seen.chosen.map(([, { effort }]) => effort), ['default', 'high', 'low'])
  assert.deepEqual([copiesOf(w).length, w.seen.warned], [1, []])
})
for (const [what, ...broken] of [['says nothing', BROKEN], ['breaks off in its answer', ...say('on'), BROKEN]]) {
  for (const [who, model, ...before] of [['another agent takes the conversation over', 'cx', user('hello'), { ...said('cc@opus', 'ALPHA'), id: 'a1' }], ['the first agent of a conversation', 'cx']]) {
    // That one has begun the conversation and keeps its session.
    if (broken.length > 1 && before.length === 0) continue
    row('38', `${who} and ${what}: each next message has the definition as its owner has it then, the conversation, and no copy is left over`, async () => {
      const w = await world()
      const sessions = w.start()
      const log = [...before, user('go on')]
      const turn = () => ask(sessions, log, { model: model + '@gpt', reasoningEffort: 'medium' })
      for (const _ of [1, 2]) {
        w.answer(...broken)
        assert.equal(why(await turn()), 'error')
        log.push(user('again'))
      }
      w.defs.set(model, { ...w.defs.get(model), command: 'repaired', env: { KEY: 'new' } })
      w.answer(...say('there'), STOP)
      assert.equal(textIn(await turn()), 'there')
      const copies = copiesOf(w)
      assert.deepEqual([copies.length, w.defs.get(copies[0]).command, w.defs.get(copies[0]).env], [1, 'repaired', { KEY: 'new' }])
      assert.match(w.seen.prompts.at(-1).words, /YOUR ROLE/)
      if (before.length > 0) assert.match(w.seen.prompts.at(-1).words, /<conversation-so-far>[^]*ALPHA/)
      log.push({ ...said(model + '@gpt', 'there'), id: 'a9' }, user('on'))
      w.answer(...OK)
      await turn()
      assert.deepEqual(copiesOf(w), copies, 'once it has answered its copy stays')
    })
  }
}
row('39', 'another model answered meanwhile: an agent that had answered gets a new session', async () => {
  const w = await world()
  const sessions = w.start()
  const first = [user('hello'), { ...said('m', 'ALPHA', 'plain'), id: 'a1' }, user('go on')]
  w.answer(...say('on'), STOP)
  await ask(sessions, first)
  const [copy] = copiesOf(w)
  w.answer(...say('here'), STOP)
  await ask(sessions, [...first, { ...said('cc', 'on'), id: 'a2' }, user('x'), { ...said('m', 'BETA', 'plain'), id: 'a3' }, user('back')])
  assert.deepEqual(w.seen.removed, [copy])
  assert.match(w.seen.prompts.at(-1).words, /<conversation-so-far>[^]*BETA/)
})
row('40', 'an agent that did not take the effort: one line in the log, and it is told again at the next message', async () => {
  const w = await world()
  const sessions = w.start()
  w.effort.takes = false
  w.answer(...say('one'), STOP)
  await ask(sessions, [user('hello')], { reasoningEffort: 'high' })
  assert.deepEqual(w.seen.warned.map((line) => /cc .*"high"/.test(line)), [true])
  w.effort.takes = true
  for (const n of [1, 2]) {
    w.answer(...say('two'), STOP)
    await ask(sessions, [user('hello'), said('cc', 'one'), user('more ' + n)], { reasoningEffort: 'high' })
  }
  assert.deepEqual([w.seen.chosen.length, w.seen.warned.length], [2, 1])
})
row('41', 'each call of DSH-NTR has a connection of its own, and one that fails says which and why', async (t) => {
  const { createNtr } = await module('ntr.js')
  const sockets = new Set()
  const server = http.createServer((request, response) => { sockets.add(request.socket); request.resume().on('end', () => response.end(JSON.stringify({ result: { ok: true, value: { sessions: [] } } }))) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const webServer = { port: server.address().port }
  const ntr = createNtr({ 'connection:authentication': { register() {} }, connection: {}, webServer }, { logger: LOGGER })
  t.after(ntr.close)
  for (const _ of [1, 2, 3]) assert.equal(await ntr.session('x'), undefined)
  assert.equal(sockets.size, 3)
  await new Promise((resolve) => { server.close(resolve) })
  await assert.rejects(ntr.session('x'), /^Error: sessions\/list: ECONNREFUSED$/)
})

const failureIn = (chunks) => [textIn(chunks), why(chunks), chunks.at(-1).reason.failure?.code, chunks.at(-1).reason.failure?.message]
const NO_ANSWER = 'fishball_agent_no_answer'
const EMPTY = { en: 'The agent ended its turn without an answer.', zh: '智能体结束了这一轮，但什么都没有回答。' }
const REFUSED = { en: 'The agent refused this turn.', zh: '智能体拒绝了这一轮。' }
const thinking = [{ type: 'block-start', index: 0, blockType: 'reasoning' }, { type: 'reasoning-delta', index: 0, text: 'hm' }]
for (const [what, ...chunks] of [['nothing at all'], ['blank text', ...say(' \n')], ['thinking only', ...thinking], ['thinking and blank text', ...thinking, ...say('\n')]]) {
  row('42', `a turn that ends with ${what} is an error in the owner's language, and the next message goes on`, async () => {
    for (const language of ['en', 'zh']) {
      const w = await world({ language: () => language })
      const sessions = w.start()
      w.answer(...chunks, STOP)
      assert.deepEqual(failureIn(await ask(sessions, [user('hello')])).slice(1), ['error', NO_ANSWER, EMPTY[language]])
      w.answer(...say('here'), STOP)
      const next = await ask(sessions, [user('hello'), user('again')])
      assert.deepEqual([textIn(next), why(next), copiesOf(w).length], ['here', 'stop', 1])
      assert.match(w.seen.prompts.at(-1).words, /again$/)
    }
  })
}

/** DSH-NTR's own sentences (0.9.2: src/bridge/turn-stream.ts, turn-facts.ts, manager.ts), and what the owner reads for them. */
const NOTE = (rest) => `\n[dsh-ntr] agent "cc" ${rest}\n`
const QUIET = NOTE('executed its tool call(s) but sent no text reply this turn — the tool details are in the ACP transcript view.')
const ENDED = (reason) => NOTE(`ended the turn with no visible output${reason}. Some agents fold upstream failures — auth, billing, rate limits — into a normal stop; try resending, and check the agent process logs if it repeats.`)
const NOTES = [
  ['no output', ENDED(''), EMPTY], ['no output, with the stop reason', ENDED(' (stop reason: end_turn)'), EMPTY],
  ['output in a background run', NOTE('produced no visible output this turn; it may have been folded into a background run; its output is in the ACP transcript view.'), EMPTY],
  ['a deferred turn', NOTE('deferred this turn to a background task run; its output is in the ACP transcript view. Send again after the background run finishes.'), EMPTY],
  ['no turn in flight', '\n[dsh-ntr] this conversation has no in-flight ACP turn to resume; the tool details are in the ACP transcript view.\n', EMPTY],
  ['a refusal', NOTE('refused this turn.'), REFUSED], ['a refusal with its reason', NOTE('refused this turn: not allowed: ask "me".\nReally.'), REFUSED, ' not allowed: ask "me".\nReally'],
  ['a refusal whose reason ends with a dot', NOTE('refused this turn: I cannot..'), REFUSED, ' I cannot.'],
]
for (const [what, note, text, reason = ''] of NOTES) {
  row('43', `DSH-NTR's note of ${what} is not shown as an answer: the turn fails`, async () => {
    for (const language of ['en', 'zh']) {
      const w = await world({ language: () => language })
      w.answer(...say(note), STOP)
      assert.deepEqual(failureIn(await ask(w.start(), [user('hello')])), ['', 'error', NO_ANSWER, text[language] + reason])
    }
  })
}
for (const [what, ...end] of [['no words'], ['DSH-NTR\'s note that it only ran tools', ...say(QUIET)]]) {
  row('44', `after a tool call, Fishball's or the agent's own, a turn may end with ${what}: a normal stop, the note not shown`, async () => {
    const w = await world()
    const sessions = w.start()
    const agent = w.answer()
    const first = ask(sessions, [user('hello')])
    await tick(20)
    const conversation = conversationIn(w, sessions)
    const waiting = conversation.wait(conversation.call('board', {}), { holdMs: 5_000, gone: never })
    const call = callIn(await first)
    const second = ask(sessions, [said('cc', ''), { role: 'tool', toolCallId: call.id, content: [{ type: 'text', text: 'R' }] }])
    await waiting
    agent.end(...end, STOP)
    assert.deepEqual(failureIn(await second), ['', 'stop', undefined, undefined])
    w.answer({ type: 'block-start', index: 0, blockType: 'tool-call' }, STOP)
    w.answer(...end, STOP)
    assert.deepEqual(failureIn(await ask(sessions, [said('cc', ''), user('more')])), ['', 'stop', undefined, undefined])
  })
}
row('45', 'the one answer without a session: empty, blank or only a note of DSH-NTR is a failure with the same code, words beside a note are the answer', async () => {
  const { createAdapter } = await module('adapter.js')
  const once = async (language, ...texts) => {
    const oneShot = { async * stream() { for (const text of texts) yield { type: 'text-delta', text }; yield STOP } }
    const { stream } = createAdapter({ ntr: { refusal: async () => undefined }, language: () => language, oneShot })
    return failureIn(await take(stream({ model: 'cc', messages: [user('x')], signal: never })))
  }
  for (const language of ['en', 'zh']) for (const texts of [[], [' \n']]) assert.deepEqual((await once(language, ...texts)).slice(1), ['error', NO_ANSWER, EMPTY[language]])
  for (const [what, note] of NOTES) assert.deepEqual((await once('en', note)).slice(0, 3), ['', 'error', NO_ANSWER], what)
  assert.deepEqual(await once('en', 'yes', ENDED('')), ['yes', 'stop', undefined, undefined])
})

/** adapter.js over an agent that tells its efforts when `tell` says so; `asked` counts the questions. */
async function telling({ probed = false, tell }) {
  const { createAdapter } = await module('adapter.js')
  const w = { asked: 0, probed }
  const ntr = {
    refusal: async () => undefined, all: async () => [{ id: 'cc' }], agents: async () => [{ id: 'cc', title: 'CC' }], catalog: async () => ({ variants: [], probed: w.probed }),
    async ask() { w.asked += 1; await tick(20); await tell(w.asked); w.probed = true },
  }
  const reasoning = { efforts: ['high'] }
  const adapter = createAdapter({ ntr, language: () => 'en', llm: { resolveModelInfo: async () => (w.probed && !probed ? { name: 'n', reasoning } : { name: 'n' }) } })
  return Object.assign(w, { reasoning, list: () => adapter.listModels(), resolve: async () => (await adapter.resolveModel('p', 'cc@opus')).reasoning })
}
row('46', 'an agent that has told nothing yet tells before its model is used for the first time, once for two at a time; one that has told and has no efforts is not asked', async () => {
  const w = await telling({ tell: async () => {} })
  assert.deepEqual(await Promise.all([w.resolve(), w.resolve()]), [w.reasoning, w.reasoning])
  assert.equal(w.asked, 1)
  const plain = await telling({ probed: true, tell: async () => {} })
  assert.deepEqual([await plain.resolve(), plain.asked], [undefined, 0])
})
row('47', 'an agent whose question failed is asked again when its model is used, not when the models are listed', async () => {
  const w = await telling({ tell: async (time) => { if (time < 3) throw new Error('not signed in') } })
  for (const _ of [1, 2]) await w.list()
  assert.equal(w.asked, 1)
  assert.deepEqual([await w.resolve(), w.asked], [undefined, 2])
  await w.list()
  assert.equal(w.asked, 2)
  assert.deepEqual([await w.resolve(), w.asked], [w.reasoning, 3])
})

/** The whole row (index.js) on DSH's own Cordis and storage, with stand-ins for DSH's other services and DSH-NTR's answers (`reporting`). */
async function plugged(t) {
  const row = await module('index.js')
  const w = await reporting([{ id: 'cc', command: 'made-up', reports: HTTP }, { id: 'fishball-own-other-1', command: 'made-up' }])
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'own-agents-row-'))
  const { ctx } = await storageContext(home)
  const adapters = []
  const agentAnswers = []
  const services = {
    llm: { registerAdapter: (_ids, adapter) => { adapters.push(adapter) }, async * stream({ signal }) { const mine = agentAnswers.shift(); yield * mine === undefined ? OK : mine.read(signal) }, resolveModelInfo: async () => ({ name: 'n' }) },
    settings: { describe: () => [] }, profileContext: { home }, ntrLlm: {}, webServer: { port: 1 }, connection: {}, 'connection:authentication': { register() {} },
  }
  for (const [name, service] of Object.entries(services)) ctx.provide(name, service)
  let fiber
  t.after(async () => { await ctx.fiber.dispose(); w.close(); await fs.rm(home, { recursive: true, force: true }) })
  const until = async (holds) => { while (!holds() && !t.signal.aborted) await tick() }
  const turn = (sessionId) => take(adapters.at(-1).stream({ sessionId, model: 'cc', messages: [SYSTEM, user('hello')], tools: [TOOL] }))
  return {
    ctx, until, defs: w.defs, before: w.before,
    async start() { const from = adapters.length; fiber = ctx.plugin(row); await until(() => adapters.length > from) },
    stop: () => fiber.dispose(),
    adapter: () => adapters.at(-1),
    /** One answered turn of the session; its copy's id. */
    async used(sessionId) {
      const before = new Set(w.defs.keys())
      assert.equal(why(await turn(sessionId)), 'stop')
      return [...w.defs.keys()].find((id) => !before.has(id))
    },
    /** A turn of the session that runs until `end(words)`, which resolves with what it came to. */
    async begun(sessionId) {
      const before = new Set(w.defs.keys())
      const mine = script()
      agentAnswers.push(mine)
      const over = turn(sessionId)
      await until(() => agentAnswers.length === 0)
      return { copy: [...w.defs.keys()].find((id) => !before.has(id)), end: (words) => { mine.end(...say(words), STOP); return over } }
    },
    /** DSH's lists of sessions come up; the one of the stored sessions is told after `wait`. */
    lists(archived, stored, wait = async () => {}) {
      ctx.provide('workspaceRegistry', { archivedSessionIds: archived })
      ctx.provide('sessionPersistence', { async list() { await wait(); return stored.map((id) => ({ header: { id } })) } })
    },
  }
}
const OTHERS = ['cc', 'fishball-own-other-1']
row('48', 'a copy goes when its session is archived, deleted or answered by another provider\'s model; the agent\'s own answer, another session\'s events and the end of a turn leave it', async (t) => {
  const w = await plugged(t)
  w.lists([], [])
  await w.start()
  const copies = {}
  for (const id of ['archived', 'deleted', 'answered', 'live']) copies[id] = await w.used(id)
  const answered = (id, message) => w.ctx.emit('session/event', { id }, { type: 'assistant/message', data: { message } })
  answered('live', said('cc', 'x'))
  answered('unknown', said('m', 'x', 'deepseek'))
  w.ctx.emit('session/event', { id: 'live' }, { type: 'turn/end', data: {} })
  await tick(50)
  assert.deepEqual([...w.defs.keys()], [...OTHERS, ...Object.values(copies)])
  for (const [id, tell] of [
    ['archived', () => w.ctx.emit('workspace/session-archived', { sessionId: 'archived' })],
    ['deleted', () => w.ctx.emit('workspace/session-deleted', { sessionIds: ['unknown', 'deleted'] })],
    ['answered', () => answered('answered', said('m', 'x', 'deepseek'))],
  ]) {
    tell()
    await w.until(() => !w.defs.has(copies[id]))
    delete copies[id]
    await tick(20)
    assert.deepEqual([...w.defs.keys()], [...OTHERS, ...Object.values(copies)], id)
  }
})
row('49', 'at the start, once DSH\'s lists of sessions are there and not before: the copies of archived, vanished and one-question sessions go, a live one, another Fishball\'s and the owner\'s agents stay', async (t) => {
  const w = await plugged(t)
  await w.start()
  const copies = []
  for (const id of ['live', 'archived', 'vanished', 'session-fishball-check-1']) copies.push(await w.used(id))
  await w.stop()
  await w.start()
  await tick(50)
  assert.deepEqual([...w.defs.keys()], [...OTHERS, ...copies])
  w.lists(['archived'], ['live', 'archived', 'session-fishball-check-1'])
  await w.until(() => w.defs.size <= OTHERS.length + 1)
  await tick(50)
  assert.deepEqual([...w.defs.keys()], [...OTHERS, copies[0]])
})
row('50', 'a session that was never used has no copy, also where its model was looked up', async (t) => {
  const w = await plugged(t)
  w.lists([], [])
  await w.start()
  assert.deepEqual((await w.adapter().listModels()).map(({ id }) => id), ['cc'])
  await w.adapter().prepareCall('fishball-agents', 'cc')
  w.ctx.emit('workspace/session-archived', { sessionId: 'never' })
  await tick(50)
  assert.deepEqual([...w.defs.keys()], OTHERS)
})
row('51', 'DSH-NTR\'s file is never seen half written, however often it is written in place beside a read', async (t) => {
  const agents = [{ id: 'cc', command: 'made-up' }, { id: 'big', command: 'x'.repeat(4_000_000) }]
  const w = await reporting(agents)
  t.after(w.close)
  const ntr = w.start()
  t.after(ntr.close)
  const whole = JSON.stringify({ agents })
  let writes = 0
  let over = false
  const write = () => { if (over) return; writeFileSync(w.file, whole); writes += 1; setImmediate(write) }
  write()
  try {
    for (let i = 0; i < 40; i += 1) {
      const [{ command }] = await Promise.all([ntr.definition('cc'), ntr.all(), new Promise((resolve) => setImmediate(resolve))])
      assert.equal(command, 'made-up')
    }
  } finally { over = true }
  assert.ok(writes > 1)
})
for (const [list, held] of [['DSH\'s list of stored sessions', 'lists'], ['DSH-NTR\'s list of agents', 'before']]) {
  row('87', `sessions that begin while the tidying at the start waits for ${list} keep their copy and their turn, a one-question one until its turn ends; what an earlier start left goes`, async (t) => {
    const w = await plugged(t)
    await w.start()
    const ONCE = 'session-fishball-check-'
    const kept = [await w.used('live')]
    for (const id of ['vanished', ONCE + 'old']) await w.used(id)
    await w.stop()
    await w.start()
    const list = Promise.withResolvers()
    let asked = false
    const wait = () => { asked = true; return list.promise }
    if (held === 'before') w.before.push(wait)
    w.lists([], ['live', ONCE + 'old'], held === 'lists' ? wait : undefined)
    await w.until(() => asked)
    const turns = [await w.begun('new'), await w.begun(ONCE + 'new')]
    kept.push(...turns.map(({ copy }) => copy))
    list.resolve()
    await w.until(() => w.defs.size <= OTHERS.length + kept.length)
    await tick(50)
    assert.deepEqual([...w.defs.keys()], [...OTHERS, ...kept])
    for (const { end } of turns) assert.deepEqual(failureIn(await end('done')), ['done', 'stop', undefined, undefined])
    for (const id of ['new', ONCE + 'new']) w.ctx.emit('session/event', { id }, { type: 'turn/end', data: {} })
    await w.until(() => !w.defs.has(kept[2]))
    await tick(50)
    assert.deepEqual([...w.defs.keys()], [...OTHERS, ...kept.slice(0, 2)])
  })
}

/** The one message of a wake with these items, each an origin, or `[origin, false]` for one that does not wake by itself. */
const wake = (...items) => ({ ...user('wake'), source: wakeSource(items.map((item, seq) => { const [origin, wakes] = [item, true].flat(); return { seq, origin, class: wakeClassOf(origin, wakes), source: 'x', key: 'k' + seq } })) })
const O = WAKE_ORIGIN
const REMINDER = wake(O.pendingRequest)
const AMBIENT = user('today', 'runtime-context')
const KINDS = { main: 'session-fishball-x', project: 'session-fishball-project-x', task: 'session-fishball-task-x' }
const ENDS = [['nothing', []], ['blank text', say(' \n')], ['thinking', thinking], ['a note', say(ENDED(''))], ['a note with the reason', say(ENDED(' (stop reason: end_turn)'))]]
const EVERY = ['main', 'project', 'task']
const COORDINATORS = ['main', 'project']
const silence = async (sessions, w, sessionId, messages, chunks = []) => {
  w.answer(...chunks, STOP)
  const [text, ...end] = failureIn(await ask(sessions, messages, { sessionId }))
  return [text.trim(), ...end.slice(0, 2)]
}
const SILENT = ['', 'stop', undefined]
const FAILED = ['', 'error', NO_ANSWER]
for (const [what, messages, silent] of [
  ['the reminder', [REMINDER], EVERY], ['the reminder and DSH\'s note of the surroundings', [AMBIENT, REMINDER], EVERY], ['two reminders', [REMINDER, REMINDER], EVERY],
  ...[O.board, O.connector, O.plugin].map((origin) => [`the reminder, and what comes along from ${origin}`, [wake([origin, false], O.pendingRequest)], EVERY]),
  ...[O.board, O.connector, O.heartbeat, O.plugin].flatMap((origin) => [[`a wake from ${origin}`, [wake(origin)], COORDINATORS], [`the reminder and a wake from ${origin}`, [REMINDER, wake(origin)], COORDINATORS]]),
  ['the owner\'s message', [user('hello')], []], ['the owner\'s message after the reminder', [REMINDER, user('hello')], []], ['the owner\'s message before the reminder', [user('hello'), REMINDER], []],
  ['a typed message of a channel', [{ ...user('hello'), source: { kind: 'user', principal: 'p' } }], []], ['an old scheduled message', [user('hello', 'schedule')], []],
  ...[O.channel, O.schedule, O.projectMessage, O.pluginInstall].flatMap((origin) => [[origin, [wake(origin)], []], [`the reminder and ${origin}`, [wake(O.pendingRequest, origin)], []]]),
  ['a card answer', [wake([O.cardAnswer, false], O.deckClose)], []], ['the reminder and a card answer', [wake([O.cardAnswer, false], O.pendingRequest)], []],
  ['a message of an unknown source', [user('hello', 'made-up')], []], ['that beside the reminder', [REMINDER, user('hello', 'made-up')], []], ['a message without a source', [{ ...user('hello'), source: undefined }], []],
  ['a wake without items', [wake()], []], ['a wake whose items are no list', [{ ...REMINDER, source: { ...REMINDER.source, items: 'x' } }], []],
  ['a wake of an unknown origin', [wake('made-up')], []], ['a wake of an unknown version', [{ ...REMINDER, source: { ...REMINDER.source, version: 2 } }], []],
  ['no message', [], []], ['only DSH\'s note of the surroundings', [AMBIENT], []],
]) {
  row('88', `a turn that got ${what} may end without a word in: ${silent.join(', ') || 'no session'}`, async () => {
    for (const [kind, sessionId] of Object.entries(KINDS)) for (const [end, chunks] of ENDS) {
      const w = await world()
      assert.deepEqual(await silence(w.start(), w, sessionId, messages, chunks), silent.includes(kind) ? SILENT : FAILED, `${kind}, ${end}`)
    }
  })
}
for (const [what, note, text, reason = ''] of [['a turn cut off', ENDED(' (stop reason: max_tokens)'), EMPTY], ...NOTES.filter(([, note]) => !note.includes('ended the turn'))]) {
  row('89', `DSH-NTR's note of ${what} is a failure also after the reminder alone`, async () => {
    for (const sessionId of Object.values(KINDS)) {
      const w = await world()
      w.answer(...say(note), STOP)
      assert.deepEqual(failureIn(await ask(w.start(), [REMINDER], { sessionId })), ['', 'error', NO_ANSWER, text.en + reason])
    }
  })
}
for (const [what, ...between] of [['with an empty answer in DSH\'s log', said('cc', '')], ['without one']]) {
  row('90', `after a silent turn, ${what}, the owner's message goes to the same session of the agent, and silence is a failure again`, async () => {
    for (const sessionId of Object.values(KINDS)) {
      const w = await world()
      const sessions = w.start()
      assert.deepEqual(await silence(sessions, w, sessionId, [REMINDER]), SILENT)
      const copies = copiesOf(w)
      assert.deepEqual(await silence(sessions, w, sessionId, [REMINDER, ...between, user('hello')]), FAILED)
      assert.deepEqual([copiesOf(w), w.acp.size], [copies, 1])
      assert.match(w.seen.prompts[1].words, /hello$/)
      assert.doesNotMatch(w.seen.prompts[1].words, /YOUR ROLE|conversation-so-far/)
    }
  })
}
row('91', 'the owner\'s message that got no answer waits on: silence after a later reminder is a failure until the agent has answered', async () => {
  for (const sessionId of Object.values(KINDS)) {
    const w = await world()
    const sessions = w.start()
    assert.deepEqual(await silence(sessions, w, sessionId, [user('hello')]), FAILED)
    for (const _ of [1, 2]) assert.deepEqual(await silence(sessions, w, sessionId, [user('hello'), REMINDER]), FAILED)
    w.answer(...OK)
    assert.equal(why(await ask(sessions, [user('hello'), REMINDER], { sessionId })), 'stop')
    assert.deepEqual(await silence(sessions, w, sessionId, [user('hello'), REMINDER, said('cc', 'ok'), REMINDER]), SILENT)
  }
})

/** A message as DSH's requests have it: with an id, and nothing of an empty answer before it. */
let ids = 0
const sent = (message, text) => ({ ...message, id: 'm' + ++ids, content: [{ type: 'text', text }] })
const reminder = (text) => sent(REMINDER, text)
const toldOf = (w) => w.seen.prompts.map(({ words }) => (words.match(/(?:first|second|owner|before) words/g) ?? []).join())
for (const restarts of [false, true]) {
  row('92', `what the agent heard in silence is not told again, though DSH's request has no answer to it${restarts ? ', also after a restart' : ''}`, async () => {
    for (const sessionId of Object.values(KINDS)) {
      const w = await world()
      let sessions = w.start()
      const messages = []
      for (const [message, chunks, end] of [[reminder('first words'), [], SILENT], [reminder('second words'), [], SILENT], [sent(user(''), 'owner words'), say('ok'), ['ok', 'stop', undefined]]]) {
        messages.push(message)
        assert.deepEqual(await silence(sessions, w, sessionId, messages, chunks), end)
        if (restarts) sessions = w.start()
      }
      assert.deepEqual(toldOf(w), ['first words', 'second words', 'owner words'])
      assert.deepEqual([copiesOf(w).length, w.acp.size], [1, 1])
    }
  })
}
row('92', 'a reminder whose turn ended in an error is told again', async () => {
  for (const sessionId of Object.values(KINDS)) {
    const w = await world()
    const sessions = w.start()
    const messages = [reminder('first words')]
    assert.deepEqual(await silence(sessions, w, sessionId, messages), SILENT)
    messages.push(reminder('second words'))
    w.answer(BROKEN)
    assert.equal(why(await ask(sessions, messages, { sessionId })), 'error')
    messages.push(sent(user(''), 'owner words'))
    assert.equal(why(await (w.answer(...OK), ask(sessions, messages, { sessionId }))), 'stop')
    assert.deepEqual(toldOf(w), ['first words', 'second words', 'second words,owner words'])
  }
})
for (const [what, meanwhile] of [['a reminder', reminder], ['the owner\'s message', (text) => sent(user(''), text)]]) {
  row('92', `${what} that came with a tool's result, in a turn that then ended without a word, is not told again`, async () => {
    for (const sessionId of Object.values(KINDS)) {
      const w = await world()
      const sessions = w.start()
      const agent = w.answer()
      const messages = [sent(user(''), 'first words')]
      const first = ask(sessions, messages, { sessionId })
      await tick(20)
      const conversation = conversationIn(w, sessions)
      const waiting = conversation.wait(conversation.call('board', {}), { holdMs: 5_000, gone: never })
      const call = callIn(await first)
      messages.push({ ...said('cc', ''), content: [call] }, sent({ role: 'tool', toolCallId: call.id }, 'RESULT'), meanwhile('second words'))
      const second = ask(sessions, messages, { sessionId })
      assert.deepEqual((await waiting).content.map(({ text }) => text).filter((text) => !text.includes('message')), ['RESULT', 'second words'])
      agent.end(STOP)
      assert.deepEqual(failureIn(await second).slice(0, 3), SILENT)
      messages.push(sent(user(''), 'owner words'))
      w.answer(...OK)
      assert.equal(why(await ask(sessions, messages, { sessionId })), 'stop')
      assert.deepEqual(toldOf(w), ['first words', 'owner words'])
      assert.equal(w.seen.prompts[1].words, 'owner words')
    }
  })
}
row('92', 'another agent gets the whole conversation, with what the one before heard in silence', async () => {
  for (const sessionId of Object.values(KINDS)) {
    const w = await world()
    const sessions = w.start()
    const messages = [sent(user(''), 'before words')]
    w.answer(...OK)
    await ask(sessions, messages, { sessionId })
    messages.push(said('cc', 'ok'), reminder('first words'))
    assert.deepEqual(await silence(sessions, w, sessionId, messages), SILENT)
    messages.push(sent(user(''), 'owner words'))
    w.answer(...OK)
    await ask(sessions, messages, { sessionId, model: 'cx' })
    assert.deepEqual(toldOf(w), ['before words', 'first words', 'before words,first words,owner words'])
    assert.match(w.seen.prompts[2].words, /YOUR ROLE/)
  }
})

/** The owner's message after a silent turn, and one more: what the agent got with each. */
async function goingOn(w, sessions, sessionId, messages) {
  for (const text of ['owner words', 'second words']) {
    messages.push(sent(user(''), text))
    assert.deepEqual(await silence(sessions, w, sessionId, messages, say('ok')), ['ok', 'stop', undefined])
    messages.push(said('cc', 'ok'))
  }
  assert.equal(w.seen.prompts.at(-1).words, 'second words', 'nothing is told twice')
  assert.deepEqual([copiesOf(w).length, w.acp.size], [1, 1])
  return w.seen.prompts.at(-2).words
}
for (const restarts of [false, true]) {
  const after = restarts ? ', also after a restart' : ''
  row('93', `DSH-NTR drops a session whose first turn was silent: the owner's message brings the role to the next one${after}`, async () => {
    for (const sessionId of Object.values(KINDS)) {
      const w = await world({ drops: true })
      const sessions = w.start()
      const messages = [reminder('first words')]
      assert.deepEqual(await silence(sessions, w, sessionId, messages), SILENT)
      assert.equal(w.acp.size, 0)
      const words = await goingOn(w, restarts ? w.start() : sessions, sessionId, messages)
      assert.match(words, /YOUR ROLE[^]*first words[^]*owner words$/)
    }
  })
  row('93', `the same where a restart had lost the agent's session of a conversation: role and conversation${after}`, async () => {
    for (const sessionId of Object.values(KINDS)) {
      const w = await world({ drops: true })
      const messages = [sent(user(''), 'before words')]
      assert.deepEqual(await silence(w.start(), w, sessionId, messages, say('hi there')), ['hi there', 'stop', undefined])
      w.acp.clear()
      const sessions = w.start()
      messages.push(said('cc', 'hi there'), reminder('first words'))
      assert.deepEqual(await silence(sessions, w, sessionId, messages), SILENT)
      assert.equal(w.acp.size, 0)
      const words = await goingOn(w, restarts ? w.start() : sessions, sessionId, messages)
      assert.match(words, /YOUR ROLE[^]*user: before words\n\nassistant: hi there[^]*first words[^]*owner words$/)
    }
  })
}
for (const [what, fails] of [['DSH-NTR keeps the session', false], ['DSH-NTR cannot say once what became of the session', true]]) {
  row('93', `${what} after a silent first turn: the same copy goes on, and nothing is told twice`, async () => {
    for (const sessionId of Object.values(KINDS)) {
      const w = await world()
      const sessions = w.start()
      const { session } = w.ntr
      let failed = 0
      if (fails) w.ntr.session = async () => { failed++; w.ntr.session = session; throw new Error('not now') }
      const messages = [reminder('first words')]
      assert.deepEqual(await silence(sessions, w, sessionId, messages), SILENT)
      assert.equal(failed, fails ? 1 : 0)
      const copies = copiesOf(w)
      assert.equal(await goingOn(w, sessions, sessionId, messages), 'owner words')
      assert.match(w.seen.prompts[0].words, /YOUR ROLE/)
      assert.deepEqual([copiesOf(w), w.seen.removed], [copies, []])
    }
  })
}
