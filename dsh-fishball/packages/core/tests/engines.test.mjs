/**
 * What the outside engines share, taken alone: JSON-RPC over lines, what a program sees of DSH's environment, a hosted session
 * with a driver of this file, and the session record. The drivers themselves are not covered here.
 * Techniques: EP, BVA (versions of the clock, sizes), ST (a session with a driver), error guessing (lines cut anywhere).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { TEST_HOMES } from 'fishball-test-helpers/dsh-world'
import { CANARY, TIME, TURN_OUTCOME, heart } from './engines/constants.mjs'

const SRC = path.join(import.meta.dirname, '..', 'src')
const LOGGER = Object.freeze({ warn() {}, info() {}, error() {}, debug() {} })
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))

const module = (...parts) => importBound(path.join(SRC, ...parts))
const row = (id, part, title, fn, options = {}) => test(`ENG-${id} ${part} ${title}`, { timeout: 60_000, ...options }, fn)

// ---------------------------------------------------------------------------------------------- JSON-RPC over lines
async function wire({ versioned = true, onRequest = async () => ({ ok: 1 }) } = {}) {
  const { createLineRpc } = await module('engines', 'line-rpc.js')
  const [input, output] = [new PassThrough(), new PassThrough()]
  const [sent, told] = [[], []]
  let broken = 0
  input.on('data', (chunk) => sent.push(...String(chunk).split('\n').filter(Boolean).map((line) => JSON.parse(line))))
  const rpc = createLineRpc({ input, output, versioned }, { request: onRequest, notification: (method, params) => told.push([method, params]), broken: () => { broken++ } }, LOGGER)
  return { rpc, input, output, sent, told, broken: () => broken, say: (message) => output.write(JSON.stringify(message) + '\n') }
}
row('RPC', 'EP 1', 'a call and its answer; two calls answered the other way round; an error answer rejects', async () => {
  const x = await wire()
  const [a, b, c] = [x.rpc.request('a', { n: 1 }), x.rpc.request('b', {}), x.rpc.request('c', {})]
  await tick()
  assert.deepEqual(x.sent.map(({ jsonrpc, method }) => [jsonrpc, method]), [['2.0', 'a'], ['2.0', 'b'], ['2.0', 'c']])
  assert.equal(new Set(x.sent.map(({ id }) => id)).size, 3)
  x.say({ jsonrpc: '2.0', id: x.sent[1].id, result: 'B' })
  x.say({ jsonrpc: '2.0', id: x.sent[2].id, error: { code: 5, message: 'no' } })
  x.say({ jsonrpc: '2.0', id: x.sent[0].id, result: null })
  assert.deepEqual([await a, await b], [null, 'B'])
  await assert.rejects(c)
})
row('RPC', 'EP 2', 'Codex\'s dialect has no jsonrpc field, in calls, notifications and answers', async () => {
  const x = await wire({ versioned: false })
  void x.rpc.request('a', {}).catch(() => {})
  x.rpc.notify('initialized')
  x.say({ id: 'theirs', method: 'may', params: {} })
  await tick()
  assert.equal(x.sent.length, 3)
  for (const message of x.sent) assert.ok(!('jsonrpc' in message), JSON.stringify(message))
  x.rpc.close()
})
row('RPC', 'EG 1', 'lines cut anywhere, inside a character too, several in one piece, and lines that are no message: each message is heard once and whole', async () => {
  const x = await wire()
  const lines = ['{"jsonrpc":"2.0","method":"é€😀","params":{"t":"é€😀"}}', '', '   ', 'noise', 'null', '7', '"text"', '[1]', '[]', '{}', '{"jsonrpc":"2.0","id":99,"result":1}', '{"jsonrpc":"2.0","method":"last"}']
  const bytes = Buffer.from(lines.join('\n') + '\n')
  for (const byte of bytes) x.output.write(Buffer.from([byte]))
  x.output.write(bytes)
  await tick(20)
  assert.deepEqual(x.told.map(([method]) => method), ['é€😀', 'last', 'é€😀', 'last'])
  assert.deepEqual(x.told[0][1], { t: 'é€😀' })
})
row('RPC', 'EP 3', 'the program\'s own request: its answer goes back under its id, text or number; one nobody knows and one that fails get an error, never a result', async () => {
  const x = await wire({ onRequest: async (method) => { if (method === 'fails') throw new Error('fbtest private detail'); return method === 'known' ? { fine: true } : undefined } })
  for (const [id, method] of [[0, 'known'], ['x-1', 'known'], [2, 'unknown'], [3, 'fails']]) x.say({ jsonrpc: '2.0', id, method, params: {} })
  await tick()
  const answerTo = (id) => x.sent.find((message) => message.id === id)
  assert.deepEqual([answerTo(0).result, answerTo('x-1').result], [{ fine: true }, { fine: true }])
  for (const id of [2, 3]) { assert.equal(typeof answerTo(id).error?.code, 'number'); assert.ok(!('result' in answerTo(id))) }
  assert.ok(!JSON.stringify(x.sent).includes('private detail'), 'the program is told the connector\'s own error')
})
row('RPC', 'ST 1', 'closed: every waiting call ends, a new one is refused, nothing more is sent, a late answer does nothing', async () => {
  const x = await wire()
  const waiting = x.rpc.request('a', {})
  await tick()
  x.rpc.close()
  await assert.rejects(waiting)
  await assert.rejects(x.rpc.request('b', {}))
  x.rpc.notify('c')
  x.say({ jsonrpc: '2.0', id: x.sent[0].id, result: 1 })
  await tick()
  assert.equal(x.sent.length, 1)
})
row('RPC', 'ST 2', 'a call given a time ends when it is over; the answer that comes later does nothing', async () => {
  const x = await wire()
  await assert.rejects(x.rpc.request('slow', {}, { timeoutMs: 20 }))
  x.say({ jsonrpc: '2.0', id: x.sent[0].id, result: 1 })
  await tick()
})
row('RPC', 'EG 2', 'a listener that fails on one message does not end the process that reads: the next message is heard', async () => {
  const { createLineRpc } = await module('engines', 'line-rpc.js')
  const output = new PassThrough()
  const told = []
  createLineRpc({ input: new PassThrough(), output, versioned: true }, { request: async () => undefined, notification(method) { if (method === 'bad') throw new TypeError('fbtest: an unexpected shape'); told.push(method) }, broken() {} }, LOGGER)
  // Without a guard the error leaves the stream's own event, where nobody can catch it: DSH ends.
  assert.doesNotThrow(() => { output.emit('data', Buffer.from('{"jsonrpc":"2.0","method":"bad"}\n{"jsonrpc":"2.0","method":"good"}\n')) })
  await tick()
  assert.deepEqual(told, ['good'])
})

// ---------------------------------------------------------------------------------------------- what a program sees
row('ENV', 'EP 1', 'a program sees a short list of names and those its engine adds; no key of anybody else\'s, nothing of DSH\'s', async () => {
  const { environmentFor } = await module('engines', 'program.js')
  const keep = { PATH: '/bin', HOME: '/h', LANG: 'C', TMPDIR: '/t', HTTPS_PROXY: 'http://p' }
  const drop = { ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'o', DEEPSEEK_API_KEY: 'd', DSH_HOME: '/d', GITHUB_TOKEN: 'g', AWS_SECRET_ACCESS_KEY: 's', CLAUDE_CODE_OAUTH_TOKEN: 'c', ANTHROPIC_AUTH_TOKEN: 't', NODE_OPTIONS: '--require /x', LD_PRELOAD: '/x', SSH_AUTH_SOCK: '/s', MINE: 'm' }
  const seen = Object.fromEntries(Object.entries(environmentFor(['MINE'], { ...keep, ...drop })).filter(([, value]) => value !== undefined))
  assert.deepEqual(seen, { ...keep, MINE: 'm' })
})

// ---------------------------------------------------------------------------------------------- a hosted session with a driver of ours
let folders = 0
/** A hosted engine whose driver is `x.program` (the newest), its store a map; `x.approvals` are the asks that wait. */
async function hosted(t, { steers = false, open: opening = async () => {} } = {}) {
  const { createHostedEngine } = await module('engines', 'hosted.js')
  const folder = path.join(TEST_HOMES, `fbtest-hosted-${process.pid}-${++folders}`)
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const x = { programs: [], approvals: [], finished: [], managed: new Set(), stored: new Map(), folder, get program() { return x.programs.at(-1) } }
  const engine = {
    id: 'codex', name: 'Fbtest', command: 'fbtest', minimum: '1.0.0', environment: [], offers: async () => ({ models: [] }),
    async open(given) {
      await opening(given)
      const program = { given, host: given.host, prompts: [], steered: [], interrupts: 0, closed: 0 }
      x.programs.push(program)
      return {
        nativeId: given.nativeId ?? 'native-' + x.programs.length, async prompt(text) { program.prompts.push(text) }, ...(steers ? { async steer(text) { program.steered.push(text) } } : {}),
        async interrupt() { program.interrupts++; if (program.deaf !== true) program.host.turnEnded({ outcome: 'stopped' }) }, async close() { program.closed++ },
      }
    },
  }
  const store = { all: () => [...x.stored.values()], get: (id) => x.stored.get(id), async put(record) { x.stored.set(record.sessionId, record) }, async close() {} }
  const make = () => {
    x.engine = createHostedEngine({
      engines: [engine], store, folder, programs: { find: async () => ({ program: '/fbtest' }), spawn() { throw new Error('unused') } }, settingsOf: () => ({ enabled: true, program: '' }),
      placeOf: () => ({ cwd: '/fbtest/work', workspaceId: null }), readLimits: () => ({ maxMessageBytes: 65_536, readSessionMessages: 12, readSessionBytes: 12_288 }), logger: LOGGER,
    })
    x.engine.bind({
      managerOf: (sessionId) => (x.managed.has(sessionId) ? 'manager' : undefined),
      approve: (call) => new Promise((resolve) => { const entry = { call, resolve }; x.approvals.push(entry); call.signal.addEventListener('abort', () => resolve({ outcome: 'cancelled', risk: 'high' }), { once: true }) }),
      ask: (asked) => new Promise((resolve) => { asked.signal.addEventListener('abort', () => resolve(undefined), { once: true }) }),
    })
    x.engine.source.onTurnFinished((sessionId, facts) => x.finished.push({ sessionId, ...facts }))
  }
  make()
  x.remake = make
  x.start = async (message = 'fbtest: go') => (await x.engine.port.start({ engine: 'codex', target: {}, title: 't', message, attachments: [], onCreated: async (sessionId) => { x.managed.add(sessionId) } })).sessionId
  x.say = (text, id = 'm-' + text) => x.program.host.put({ id, type: 'message', role: 'assistant', text, status: 'done' })
  t.after(() => x.engine.close())
  return x
}
row('HOSTED', 'BVA 1', 'an idle session\'s program is closed after ten minutes, not before; the next message resumes the same conversation; a session at work, or waiting for an answer, is never closed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve)) }
  const x = await hosted(t)
  const sessionId = await x.start()
  const first = x.program
  const waiting = first.host.approve({ callId: 'c', toolName: 'bash', args: { command: 'x' }, reason: '', mode: 'danger-full-access', summary: 'x' })
  t.mock.timers.tick(10 * TIME.idleMs)
  await flush()
  assert.equal(first.closed, 0, 'closed while a call waits for its answer')
  x.approvals[0].resolve({ outcome: 'allowed', risk: 'high' })
  assert.equal((await waiting).outcome, 'allowed')
  first.host.turnEnded({ outcome: 'completed' })
  await flush()
  t.mock.timers.tick(TIME.idleMs - 1)
  await flush()
  assert.equal(first.closed, 0, 'closed too early')
  t.mock.timers.tick(1)
  await flush()
  assert.equal(first.closed, 1)
  assert.equal(x.finished.length, 1, 'the close was reported')
  await x.engine.port.message({ sessionId, message: 'fbtest: more', attachments: [] })
  assert.equal(x.programs.length, 2)
  assert.equal(x.program.given.nativeId, 'native-1')
  assert.deepEqual(x.program.prompts, ['fbtest: more'])
  // A message starts the ten minutes anew.
  x.program.host.turnEnded({ outcome: 'completed' })
  await flush()
  t.mock.timers.tick(TIME.idleMs - 1)
  await x.engine.port.message({ sessionId, message: 'fbtest: again', attachments: [] })
  t.mock.timers.tick(TIME.idleMs)
  await flush()
  assert.equal(x.program.closed, 0, 'the old clock closed a session at work')
})
row('HOSTED', 'DT 1', 'once a turn is over (completed, stopped, exited, released, closed), what it still asks is cancelled, never allowed', async (t) => {
  const ends = {
    completed: (x) => x.program.host.turnEnded({ outcome: 'completed' }), stopped: (x, sessionId) => x.engine.port.stop({ sessionId }), exited: (x) => x.program.host.exited(),
    released: (x, sessionId) => { x.managed.delete(sessionId); x.engine.sweep() }, closed: (x) => x.engine.close(),
  }
  for (const [how, end] of Object.entries(ends)) {
    const x = await hosted(t)
    const sessionId = await x.start()
    const { host } = x.program
    const ask = (callId) => host.approve({ callId, toolName: 'bash', args: { command: 'rm' }, reason: '', mode: 'danger-full-access', summary: 'rm' })
    const waiting = ask('before')
    await end(x, sessionId)
    assert.equal((await waiting).outcome, 'cancelled', how)
    assert.equal((await ask('after')).outcome, 'cancelled', how + ', asked afterwards')
    assert.equal(await host.ask({ callId: 'q', questions: [{ id: 'q', question: '?' }] }), undefined, how)
    assert.equal(x.approvals.length, 1, how + ': a call of no turn was offered')
    if (['released', 'closed'].includes(how)) { await tick(20); assert.equal(x.program.closed, 1, how) }
  }
})
row('HOSTED', 'ST 1', 'a turn ends once: a second end, the exit of its program after it and a second exit are passed over; the next turn is a new one', async (t) => {
  const x = await hosted(t)
  const sessionId = await x.start()
  x.say('one')
  x.program.host.turnEnded({ outcome: 'completed' })
  x.program.host.turnEnded({ outcome: 'failed', message: 'late' })
  x.program.host.exited()
  x.program.host.exited()
  assert.equal(x.finished.length, 1)
  assert.deepEqual([x.finished[0].outcome, x.finished[0].finalMessage.text], [TURN_OUTCOME.completed, 'one'])
  await x.engine.port.message({ sessionId, message: 'two', attachments: [] })
  assert.equal(x.programs.length, 2)
  x.say('two!')
  x.program.host.turnEnded({ outcome: 'completed' })
  assert.deepEqual([x.finished.length, x.finished.at(-1).finalMessage.text], [2, 'two!'])
})
row('HOSTED', 'EP 1', 'a session that cannot be opened, and one that nobody would manage, leave nothing: no session, no program, no turn', async (t) => {
  const broken = await hosted(t, { open: async () => { throw Object.assign(new Error('fbtest'), { code: 'x' }) } })
  await assert.rejects(broken.start())
  assert.equal(broken.stored.size, 0)
  const x = await hosted(t)
  await assert.rejects(x.engine.port.start({ engine: 'codex', target: {}, title: 't', message: 'm', attachments: [], onCreated: async () => {} }))
  assert.equal(x.program.closed, 1)
  assert.deepEqual(x.program.prompts, [])
})
row('HOSTED', 'ST 2', 'after a stop of DSH in a turn: the turn is found cut once, its record is closed as interrupted, and the next message goes on in the same conversation', async (t) => {
  const x = await hosted(t)
  const sessionId = await x.start()
  x.program.host.put({ id: 'call-1', type: 'tool', name: 'bash', kind: 'command', title: 'ls', status: 'running' })
  await x.engine.close()
  assert.equal(x.finished.length, 0, 'the end of DSH was reported by the DSH that ended')
  x.remake()
  await x.engine.resume()
  const cut = await x.engine.source.cutTurnOf(sessionId, 1)
  assert.equal(cut.outcome, TURN_OUTCOME.stopped)
  assert.match(cut.stop.message, /interrupted/)
  const entries = (await x.engine.recordOf(sessionId)).page().entries
  assert.ok(entries.every(({ status }) => status !== 'running'), 'the record still shows something running')
  assert.deepEqual(entries.filter(({ type }) => type === 'turn').map(({ state, outcome }) => [state, outcome]), [['ended', 'stopped']])
  await x.engine.port.message({ sessionId, message: 'on', attachments: [] })
  assert.equal(x.program.given.nativeId, 'native-1')
  assert.notEqual((await x.engine.source.cutTurnOf(sessionId, 1))?.outcome, TURN_OUTCOME.completed)
})
row('HOSTED', 'EG 1', 'a message for the program while it is being stopped, and two at once on a closed session: one program, no turn lost or doubled', async (t) => {
  const x = await hosted(t)
  const sessionId = await x.start()
  x.program.host.turnEnded({ outcome: 'completed' })
  x.program.host.exited()
  await Promise.allSettled(['a', 'b', 'c'].map((message) => x.engine.port.message({ sessionId, message, attachments: [] })))
  assert.equal(x.programs.length, 2, 'two programs on one conversation')
  for (let i = 0; i < 6; i++) { x.program.host.turnEnded({ outcome: 'completed' }); await tick() }
  assert.deepEqual(x.program.prompts, ['a', 'b', 'c'])
})

// ---------------------------------------------------------------------------------------------- the record
async function record(t, { now = Date.now } = {}) {
  const { openRecord } = await module('engines', 'record.js')
  const folder = path.join(TEST_HOMES, `fbtest-record-${process.pid}-${++folders}`)
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const open = () => openRecord(folder, 'eng_fbtest', { now, onFailed(error) { throw error } })
  return { open, record: await open(), text: () => fs.readdirSync(folder).map((name) => fs.readFileSync(path.join(folder, name), 'utf8')).join(''), folder }
}
const message = (id, text, more = {}) => ({ id, type: 'message', role: 'assistant', text, turn: 1, status: 'done', ...more })
row('RECORD', 'EP 1', 'a later version of an entry takes its place: same pos, higher seq, first time kept; pos follows the order of arrival', async (t) => {
  const x = await record(t)
  x.record.put(message('a', 'A'))
  x.record.put({ id: 'call', type: 'tool', name: 'bash', kind: 'command', title: 'ls', status: 'running', turn: 1 })
  x.record.put(message('b', 'B'))
  const { next } = x.record.page()
  x.record.put({ id: 'call', status: 'done', output: 'files', exitCode: 0 })
  const { entries } = x.record.page()
  assert.deepEqual(entries.map(({ id }) => id), ['a', 'call', 'b'], 'a call that ended late jumped down')
  assert.deepEqual([entries[1].title, entries[1].output, entries[1].status], ['ls', 'files', 'done'])
  assert.equal(new Set(entries.map(({ pos }) => pos)).size, 3)
  assert.deepEqual(x.record.page({ after: next }).entries.map(({ id }) => id), ['call'])
  assert.deepEqual(x.record.page({ before: entries[1].pos }).entries.map(({ id }) => id), ['a'])
  await x.record.written()
})
row('RECORD', 'BVA 1', 'a page holds at most 100 entries and 256 KB and a text at most 16 KB, says that there is more, and one entry can be had whole', async (t) => {
  const x = await record(t)
  for (let i = 0; i < 101; i++) x.record.put(message('m' + i, 'text ' + i))
  const newest = x.record.page()
  assert.deepEqual([newest.entries.length, newest.more, newest.entries.at(-1).id], [100, true, 'm100'])
  const older = x.record.page({ before: newest.entries[0].pos })
  assert.deepEqual([older.entries.length, older.more], [1, false])
  const long = 'é'.repeat(30 * 1024)
  for (let i = 0; i < 40; i++) x.record.put(message('long' + i, long))
  const page = x.record.page()
  assert.ok(Buffer.byteLength(JSON.stringify(page.entries)) <= 300 * 1024, 'the page is too large')
  assert.equal(page.more, true)
  const shown = page.entries.at(-1)
  assert.ok(Buffer.byteLength(shown.text) <= 16 * 1024 + 8 && shown.truncated === true && !shown.text.includes('\ufffd'))
  assert.equal(x.record.page({ id: 'long39' }).entries[0].text, long)
  await x.record.written()
})
row('RECORD', 'ST 1', 'opened again it is the same, its cursor still good; a last line cut by a crash is passed over', async (t) => {
  const x = await record(t)
  x.record.put(message('a', 'A'))
  x.record.put(message('b', 'B'))
  const { next } = x.record.page()
  await x.record.written()
  const [file] = fs.readdirSync(x.folder)
  fs.appendFileSync(path.join(x.folder, file), '{"id":"half","type":"mess')
  const again = await x.open()
  assert.deepEqual(again.page().entries.map(({ id, text }) => [id, text]), [['a', 'A'], ['b', 'B']])
  const { seq, pos } = again.put(message('c', 'C'))
  assert.ok(seq > next && pos > again.get('b').pos)
  assert.deepEqual(again.page({ after: next }).entries.map(({ id }) => id), ['c'])
  await again.written()
  assert.deepEqual((await x.open()).page().entries.map(({ id }) => id), ['a', 'b', 'c'], 'the entry after a half line is lost')
})
row('RECORD', 'EP 2', 'keys are masked before anything is kept, in every field and in a growing text; the file is its owner\'s alone', async (t) => {
  const x = await record(t)
  x.record.put(message('a', 'the key is ' + CANARY.output))
  x.record.put({ id: 'call', type: 'tool', name: 'bash', kind: 'command', title: 'export K=' + CANARY.output, input: JSON.stringify({ command: 'curl -H "Authorization: Bearer ' + CANARY.said + '"' }), output: CANARY.said, diffs: [{ path: '/x', change: 'add', old: '', new: 'token=' + CANARY.output }], turn: 1, status: 'done' })
  x.record.put(message('g', 'half ' + CANARY.output, { status: 'running' }), { growing: true })
  await x.record.written()
  for (const secret of [CANARY.output, CANARY.said]) {
    assert.ok(!JSON.stringify(x.record.page()).includes(heart(secret)), 'shown')
    assert.ok(!x.text().includes(heart(secret)), 'written')
  }
  const [file] = fs.readdirSync(x.folder)
  assert.equal(fs.statSync(path.join(x.folder, file)).mode & 0o077, 0)
})
