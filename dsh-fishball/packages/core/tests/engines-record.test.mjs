/**
 * A local engine's session in the work session reader: the real hosted session, record, record link and reader route
 * (work-session/index.js); the driver, the page stream and DSH's route registry are stand-ins.
 * Techniques: EP (the parts of a read, the entry types whose words differ), ST (follow, a change, leave), DT (a session's state),
 * error guessing (a key on every path, an unknown session, malformed cursors).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { importBound } from 'fishball-test-helpers/bind'
import { TEST_HOMES } from 'fishball-test-helpers/dsh-world'
import { SEAM_PAGE_STREAM, SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { CANARY, heart } from './engines/constants.mjs'

const source = (...parts) => importBound(path.join(import.meta.dirname, '..', 'src', ...parts))
const { createHostedEngine } = await source('engines', 'hosted.js')
const { createRecordLink } = await source('engines', 'record-link.js')
const { registerWorkSessions } = await source('work-session', 'index.js')

const LOGGER = Object.freeze({ warn() {}, info() {}, error() {}, debug() {} })
const HERE = Object.freeze({ targetId: 'local', endpointEpoch: 'here' })
/** More than the link's 250 ms between two hints. */
const HINT_MS = 400
let folders = 0

async function world(t) {
  const folder = path.join(TEST_HOMES, `fbtest-engine-link-${process.pid}-${++folders}`)
  const x = { approvals: [], asked: [] }
  const stored = new Map()
  const engine = createHostedEngine({
    engines: [{
      id: 'codex', name: 'Fbtest', command: 'fbtest', minimum: '1.0.0', environment: [], offers: async () => ({ models: [] }),
      async open({ host }) { x.host = host; return { nativeId: 'n', async prompt() {}, async interrupt() { host.turnEnded({ outcome: 'stopped' }) }, async close() {} } },
    }],
    store: { all: () => [...stored.values()], get: (id) => stored.get(id), async put(record) { stored.set(record.sessionId, record) }, async close() {} },
    folder, programs: { find: async () => ({ program: '/fbtest' }) }, settingsOf: () => ({ enabled: true, program: '' }),
    placeOf: () => ({ cwd: '/fbtest/work', workspaceId: null }), readLimits: () => ({ maxMessageBytes: 65_536, readSessionMessages: 12, readSessionBytes: 12_288 }), logger: LOGGER,
  })
  engine.bind({
    managerOf: () => 'manager', approve: () => new Promise((resolve) => { x.approvals.push(resolve) }), ask: () => new Promise((resolve) => { x.asked.push(resolve) }),
  })
  const routes = new Map()
  let topic
  const link = createRecordLink(engine, { logger: LOGGER })
  const stop = registerWorkSessions({ logger: () => LOGGER, connection: { fetch: { register(route) { routes.set(route.path, route); return async () => {} } } } }, {
    page: { register(name, provider) { assert.equal(name, SEAM_PAGE_STREAM.topic.workSession); topic = provider; return () => {} } },
    targets: { linkOf: ({ targetId, endpointEpoch }) => (targetId === HERE.targetId && endpointEpoch === HERE.endpointEpoch ? link : undefined), service: { list: () => ({ targets: [{ ...HERE, name: 'This machine' }] }) } },
  })
  t.after(async () => { await stop(); await engine.close(); fs.rmSync(folder, { recursive: true, force: true }) })
  const send = async (method, query) => {
    const url = new URL('http://localhost' + SEAM_WORK_SESSION.route)
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
    return (await routes.get(SEAM_WORK_SESSION.route).fetch(new Request(url, { method }))).json()
  }
  const { sessionId } = await engine.port.start({ engine: 'codex', target: {}, title: 'fbtest title', message: 'go', attachments: [], onCreated: async () => {} })
  return Object.assign(x, {
    engine, sessionId, get: (part = {}) => send('GET', { ...HERE, sessionId, reader: 'r', ...part }), leave: () => send('POST', { reader: 'r' }),
    count: () => topic.frame()[`${HERE.endpointEpoch}/${sessionId}`],
  })
}
const only = (page, type) => page.entries.filter((entry) => entry.type === type)

test('ENG-LINK-EP-01 a read is the page the reader draws: title, state, name, the message, entries in the order they stand; changes since a cursor; the page before; one whole entry', async (t) => {
  const x = await world(t)
  const first = await x.get()
  assert.deepEqual([first.ok, first.title, first.state, first.target, first.more], [true, 'fbtest title', 'running', 'This machine', false])
  assert.deepEqual(first.entries.map(({ type, role, text }) => [type, role, text]), [['turn', undefined, undefined], ['message', 'principal', 'go']])
  const long = 'x '.repeat(20_000)
  x.host.put({ id: 'call', type: 'tool', name: 'bash', kind: 'command', title: 'ls', status: 'running' })
  x.host.put({ id: 'say', type: 'message', role: 'assistant', text: long, status: 'done' })
  x.host.put({ id: 'call', status: 'done', output: 'files', exitCode: 0 })
  const changed = await x.get({ after: first.next })
  assert.deepEqual(changed.entries.map(({ id }) => id), ['call', 'say'], 'a call that ended late jumped down')
  assert.equal(changed.entries[1].truncated, true)
  assert.equal((await x.get({ entry: 'say' })).entries[0].text, long)
  assert.deepEqual((await x.get({ before: changed.entries[0].pos })).entries.map(({ type }) => type), ['turn', 'message'])
  assert.deepEqual((await x.get({ after: changed.next })).entries, [])
})
test('ENG-LINK-EP-02 what the record words differently: an allowed approval, a question and its answer, and file changes read as those of a DSH session', async (t) => {
  const x = await world(t)
  const approving = x.host.approve({ callId: 'c', toolName: 'bash', args: {}, reason: '', mode: 'danger-full-access', summary: 'rm' })
  assert.equal((await x.get()).state, 'waiting')
  x.approvals[0]({ outcome: 'allowed', risk: 'high' })
  await approving
  const asking = x.host.ask({ callId: 'q', questions: [{ id: 'a', question: 'Which?', header: 'h' }, { id: 'b', question: 'When?' }] })
  assert.deepEqual([(await x.get()).state, only(await x.get(), 'question')[0].questions], ['waiting', ['Which?', 'When?']])
  x.asked[0]([{ id: 'a', selected: ['one', 'two'], custom: 'three' }, { id: 'b', selected: ['now'] }])
  await asking
  x.host.put({ id: 'files', type: 'tool', name: 'fileChange', kind: 'edit', title: 'f', status: 'done', diffs: [
    { path: 'new', change: 'add', old: '', new: 'n' }, { path: 'gone', change: 'delete', old: 'o', new: '' }, { path: 'there', change: 'move', to: 'here', old: 'o', new: 'n' },
  ] })
  const page = await x.get()
  assert.equal(page.state, 'running')
  assert.equal(only(page, 'approval')[0].decision, 'allowed-once')
  const [question] = only(page, 'question')
  assert.deepEqual([question.answer, question.answers], ['one, two, three\nnow', undefined])
  assert.deepEqual(only(page, 'tool')[0].diffs, [{ path: 'new', change: 'add', old: null, new: 'n' }, { path: 'gone', change: 'edit', old: 'o', new: '' }, { path: 'there', change: 'edit', old: 'o', new: 'n' }])
  x.host.turnEnded({ outcome: 'completed' })
  assert.equal((await x.get()).state, 'idle')
})
test('ENG-LINK-ST-01 a followed session moves its count when its record changes, at most once per interval; one that was left does not', async (t) => {
  const x = await world(t)
  await x.get()
  const before = x.count()
  await sleep(HINT_MS)
  assert.equal(x.count(), before, 'moved with nothing changed')
  for (let i = 0; i < 20; i++) x.host.put({ id: 'm' + i, type: 'message', role: 'assistant', text: 't', status: 'done' })
  await sleep(HINT_MS)
  assert.equal(x.count(), before + 1)
  await x.leave()
  assert.equal(x.count(), undefined)
  x.host.put({ id: 'late', type: 'message', role: 'assistant', text: 't', status: 'done' })
  await sleep(HINT_MS)
  await x.get()
  assert.equal(x.count(), before + 2, 'the session left was still followed')
})
test('ENG-LINK-EG-01 no key reaches the page, also in shapes only the session record masks; an unknown session and a malformed cursor are refused', async (t) => {
  const x = await world(t)
  const url = 'postgres://me:' + 'fbtestcanaryUrl1' + '@host/db'
  x.host.put({ id: 'k', type: 'tool', name: 'bash', kind: 'command', title: 'connect ' + url, input: 'PGPASSWORD=fbtestcanaryPg1 PGPASSWORD="fbtestcanaryQuoted, two words"', output: CANARY.output + '\n' + CANARY.said, status: 'done' })
  for (const part of [{}, { entry: 'k' }]) {
    const text = JSON.stringify(await x.get(part))
    for (const secret of ['fbtestcanaryUrl', 'fbtestcanaryPg', 'two words', heart(CANARY.output), heart(CANARY.said)]) assert.ok(!text.includes(secret), secret)
  }
  assert.deepEqual(await x.get({ sessionId: 'eng_unknown' }), { ok: false, code: 'unknown-session' })
  for (const after of ['-1', 'x', '1.5']) assert.deepEqual(await x.get({ after }), { ok: false, code: 'invalid-arguments' })
})
