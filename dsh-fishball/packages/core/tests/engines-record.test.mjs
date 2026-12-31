/**
 * A local engine's session as the owner reads it (DESIGN §44, §45.2, §45.3): the real hosted session, its record and its record link
 * (src/engines/record-link.js), and core's relayed work sessions over them; the driver and what ./work-session/relay.mjs stands in
 * for are not real.
 * Techniques: EP (the parts of a read, the entry types whose words differ), ST (open, a change, a text sent into a running turn, leave),
 * DT (a session's state), error guessing (a key on every path, an unknown session, malformed cursors).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { importBound } from 'fishball-test-helpers/bind'
import { until } from 'fishball-test-helpers/wait'
import { SEAM_TARGETS } from 'fishball-shared/ui-seam'
import { CANARY, heart } from './engines/constants.mjs'
import { LOGGER, hosted } from './engines/hosted-world.mjs'
import { ITEM } from './work-session/dsh-log.mjs'
import { ACTION, relayOver } from './work-session/relay.mjs'

const { createRecordLink } = await importBound(path.join(import.meta.dirname, '..', 'src', 'engines', 'record-link.js'))

const HERE = Object.freeze({ targetId: 'local', endpointEpoch: 'here' })
const READER = 'r'
/** More than the link's 250 ms between two hints. */
const HINT_MS = 400
const WAIT_MS = 3_000
/** More than an idle session may take to start on a text, less than a page's lease. */
const RESTED_MS = 60_000

async function world(t) {
  const x = hosted(t)
  const link = createRecordLink(x.engine, { logger: LOGGER })
  const sessionId = await x.start('go')
  const reads = []
  const counted = { ...link, readResource: (uri) => { reads.push(uri); return link.readResource(uri) }, callTool: async () => ({ ok: true, sessions: [{ sessionId, engine: 'codex' }] }) }
  const relay = relayOver(t, { targets: {
    linkOf: ({ targetId, endpointEpoch }) => (targetId === HERE.targetId && endpointEpoch === HERE.endpointEpoch ? counted : undefined),
    callTool: async (_source, _name, { sessionId: id, message }) => ({ ok: true, ...await x.message(id, message) }),
    service: { list: () => ({ targets: [{ ...HERE, name: 'This machine', kind: SEAM_TARGETS.kind.local }] }) },
  } })
  return Object.assign(x, {
    host: x.program.host, sessionId, relay, reads,
    /** One read of the record, as the relay makes them. */
    get: ({ sessionId: id = sessionId, ...part } = {}) => link.readResource(`dsh-agent://session/${id}/record?${new URLSearchParams(part)}`),
    async opened() {
      const answer = await relay.ask(ACTION.open, { reader: READER, ...HERE, sessionId, title: '' })
      assert.equal(answer.ok, true, JSON.stringify(answer))
      return answer.relayId
    },
    /** The stored conversation comes to hold `test`. */
    async holds(relayId, test, what) { assert.ok(await until(() => test(relay.session(relayId).log.items()), WAIT_MS), what + ': ' + JSON.stringify(relay.session(relayId).log.items())) },
  })
}
const only = (page, type) => page.entries.filter((entry) => entry.type === type)

test('ENG-LINK-EP-01 a read is a page of the record: title, state, the message, entries in the order they stand; changes since a cursor; the page before; one whole entry', async (t) => {
  const x = await world(t)
  const first = await x.get()
  assert.deepEqual([first.ok, first.title, first.state, first.more], [true, 'fbtest title', 'running', false])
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
  const approving = x.host.approve({ callId: 'c', toolName: 'bash', args: { command: 'rm' }, reason: '', mode: 'danger-full-access', summary: 'rm' })
  assert.equal((await x.get()).state, 'waiting')
  await x.answer(x.offers()[0], 'allow')
  await approving
  const asking = x.host.ask({ callId: 'q', questions: [{ id: 'a', question: 'Which?', header: 'h', multiSelect: true, options: [{ label: 'one' }, { label: 'two' }] }, { id: 'b', question: 'When?', options: [{ label: 'now' }] }] })
  assert.deepEqual([(await x.get()).state, only(await x.get(), 'question')[0].questions], ['waiting', ['Which?', 'When?']])
  const [, { sourceSessionId, payload, offer }] = x.offers()
  await x.requests.answerQuestion({ sessionId: sourceSessionId, questionId: payload.approvalId, offerId: offer.offerId, answers: [{ id: 'a', selected: ['one', 'two'], custom: 'three' }, { id: 'b', selected: ['now'] }] })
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
test('ENG-LINK-ST-01 a shown session holds what it said and did, and what it goes on to say, each once and read at most once per interval; one that was left is read no more', async (t) => {
  const x = await world(t)
  x.host.put({ id: 'call', type: 'tool', name: 'bash', kind: 'command', title: 'ls', status: 'running' })
  const relayId = await x.opened()
  assert.equal(x.relay.frame()[relayId].agent, 'Codex')
  const { length: before } = x.reads
  await sleep(HINT_MS)
  assert.equal(x.reads.length, before, 'read with nothing changed')
  x.host.put({ id: 'call', status: 'done', output: 'files', exitCode: 0 })
  const words = Array.from({ length: 20 }, (_, i) => 'said ' + i)
  for (const text of words) x.host.put({ id: text, type: 'message', role: 'assistant', text, status: 'done' })
  await sleep(HINT_MS)
  assert.equal(x.reads.length, before + 1)
  const items = x.relay.session(relayId).log.items()
  assert.deepEqual(items.filter(({ is }) => is !== ITEM.call).map(({ text }) => text), ['go', ...words])
  assert.deepEqual(items.filter(({ is }) => is === ITEM.call).map(({ name, args, result }) => [name, args.command, result?.text]), [['bash', 'ls', 'files']])
  await x.relay.ask(ACTION.leave, { reader: READER })
  x.host.put({ id: 'late', type: 'message', role: 'assistant', text: 't', status: 'done' })
  await sleep(HINT_MS)
  assert.deepEqual([x.reads.length, x.relay.frame()], [before + 1, {}], 'the session left was still followed')
})
test('ENG-LINK-ST-02 a text sent to an agent that takes none in its turn waits until the turn is over, then stands as the next turn\'s; one that a stop dropped is lost', async (t) => {
  const x = await world(t)
  const relayId = await x.opened()
  const send = (text) => x.relay.ask(ACTION.send, { relayId, text, submissionId: text })
  const pending = () => x.relay.frame()[relayId].pending.map(({ text, lost }) => [text, lost])
  assert.deepEqual(await send('and then'), { ok: true })
  x.host.put({ id: 'm', type: 'message', role: 'assistant', text: 'busy', status: 'done' })
  await x.holds(relayId, (items) => items.some(({ text }) => text === 'busy'), 'precondition: read again')
  assert.deepEqual(pending(), [['and then', false]])
  x.host.turnEnded({ outcome: 'completed' })
  await x.holds(relayId, (items) => items.at(-1).text === 'and then', 'the next turn')
  assert.ok(await until(() => pending().length === 0, WAIT_MS), JSON.stringify(pending()))
  assert.deepEqual(x.relay.session(relayId).log.story().map(({ end, items }) => [end?.kind, items.map(({ text }) => text)]), [['completed', ['go', 'busy']], [undefined, ['and then']]])
  assert.deepEqual(await send('never'), { ok: true })
  await x.engine.port.stop({ sessionId: x.sessionId })
  x.relay.timers.pass(RESTED_MS)
  assert.ok(await until(() => pending().some(([, lost]) => lost), WAIT_MS), JSON.stringify(pending()))
  assert.deepEqual(pending(), [['never', true]])
})
test('ENG-LINK-EG-01 no key reaches the page, also in shapes only the session record masks; an unknown session and a malformed cursor are refused', async (t) => {
  const x = await world(t)
  const url = 'postgres://me:' + 'fbtestcanaryUrl1' + '@host/db'
  x.host.put({ id: 'k', type: 'tool', name: 'bash', kind: 'command', title: 'connect ' + url, input: 'PGPASSWORD=fbtestcanaryPg1 PGPASSWORD="fbtestcanaryQuoted, two words"', output: CANARY.output + '\n' + CANARY.said, status: 'done' })
  const { log } = x.relay.session(await x.opened())
  for (const shown of [await x.get(), await x.get({ entry: 'k' }), log.events, x.relay.frame()]) {
    const text = JSON.stringify(shown)
    for (const secret of ['fbtestcanaryUrl', 'fbtestcanaryPg', 'two words', heart(CANARY.output), heart(CANARY.said)]) assert.ok(!text.includes(secret), secret)
  }
  assert.deepEqual(await x.get({ sessionId: 'eng_unknown' }), { ok: false, code: 'unknown-session' })
  for (const after of ['-1', 'x', '1.5']) assert.deepEqual(await x.get({ after }), { ok: false, code: 'invalid-arguments' })
})
