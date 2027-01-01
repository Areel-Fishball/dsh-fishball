/**
 * Relayed work sessions on a real DSH (DESIGN §45.2, "One shape", "Only while it is viewed", "Never an agent here"): a booted DSH with
 * core alone, a fake target whose record a case writes (./work-session/world.mjs), the owner's route and the page stream over HTTP.
 * What DSH has of a session is read from DSH (./work-session/sys-world.mjs). The rules in between are work-session.test.mjs's.
 * Techniques: ST (made, appended to, left, a crash, the next start), EP (who asks the route, whose session the parent is), error guessing
 * (an id that only looks like one of ours, a title DSH takes for empty, a log its reader refuses).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { after, before } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { SEAM_PAGE_STREAM, SEAM_TARGETS, SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { caseTest } from 'fishball-test-helpers/cases'
import { newHome, removeHome } from 'fishball-test-helpers/dsh-world'
import { JsonSseProbe } from 'fishball-test-helpers/sse-wire'
import { until } from 'fishball-test-helpers/wait'
import { bootCore } from './support/core-world.mjs'
import { credentialNamesOf } from './support/targets-oracle.mjs'
import { RecordBook } from './work-session/record.mjs'
import { ACTION, LOOPBACK, REFUSAL, RecordConnector, recordUri } from './work-session/world.mjs'

const { route: ROUTE, idPrefix } = SEAM_WORK_SESSION
const OPTIONS = Object.freeze({ timeout: 240_000 })
const WAIT = Object.freeze({ connectMs: 60_000, changeMs: 10_000, quietMs: 300, pollMs: 50 })
const LABEL = 'fbtest-work-session'
const EXTENSION = path.join(import.meta.dirname, 'work-session', 'sys-world.mjs')
/** core's package tests may not install the board (TESTING.md Independence): its row is off, the port is a stand-in. */
const OVERLAY = Object.freeze([Object.freeze({ id: 'fishball-taskboard', disabled: true })])
const HTTP = Object.freeze({ post: 'POST', get: 'GET', put: 'PUT', ok: 200 })
/** DSH's words. */
const DSH = Object.freeze({ side: 'side', held: 'session/writer-held', notFound: 'session/not-found', user: 'user/message', assistant: 'assistant/message', call: 'tool/call' })
const TASK = 't-fbtest'
const show = (value) => JSON.stringify(value)

const books = { 's-1': new RecordBook({ title: 'fbtest first' }), 's-2': new RecordBook({ title: 'fbtest second' }), 's-blank': new RecordBook({ title: '\u200b\u200b' }) }
const [FIRST, SECOND, BLANK] = Object.keys(books)
const W = { home: newHome(LABEL) }

const boot = () => bootCore(W.home, { extension: EXTENSION, overlay: OVERLAY })
/** The target as DSH now has it, once it is connected. */
async function connected(targetId) {
  let view
  assert.ok(await until(async () => { view = (await W.h.call('targets')).targets.find((target) => target.targetId === targetId); return view?.state === SEAM_TARGETS.state.connected }, WAIT.connectMs, WAIT.pollMs), 'harness: connected: ' + show(view))
  return view
}
/** The next start on the same home; the target connects by itself. */
async function restarted() {
  W.h = await boot()
  await connected(W.target.targetId)
}
before(async () => {
  W.fake = await new RecordConnector({ read: (uri) => {
    const [, sessionId, search] = /session\/([^/]+)\/record\??(.*)$/.exec(uri)
    return { page: books[sessionId].page(new URLSearchParams(search)) }
  } }).open()
  for (const book of Object.values(books)) { book.start(); book.hear('do it'); book.say('on it') }
  // Words while a call runs: the order that DSH's reader of stored logs refuses. The crash and the next start have it too.
  books[SECOND].call()
  books[SECOND].say('meanwhile')
  W.h = await boot()
  W.main = (await W.h.call('ensure')).id
  const added = await W.h.call('targetAction', { op: 'add', args: [W.fake.url(LOOPBACK)] })
  assert.equal(added?.ok, true, 'harness: ' + show(added))
  const { targets } = await W.h.call('targets')
  await W.h.call('credSet', { ref: credentialNamesOf(targets.find(({ targetId }) => targetId === added.targetId)).tokenRef, value: W.fake.addEntry().secret })
  W.target = await connected(added.targetId)
}, OPTIONS)
after(async () => { await W.h?.stop(); await W.fake?.stop(); removeHome(W.home, LABEL) })

let page = 0
const ask = async (body) => (await W.h.request(ROUTE, { method: HTTP.post, body })).json
const sourceOf = (sessionId) => ({ targetId: W.target.targetId, endpointEpoch: W.target.endpointEpoch, sessionId })
const leave = (reader) => ask({ action: ACTION.leave, reader })
/** One page opens a session, and leaves it with the case; answers its reader and its relay id. */
async function opened(t, sessionId) {
  const reader = 'r-' + ++page
  t.after(() => leave(reader))
  const answer = await ask({ action: ACTION.open, reader, ...sourceOf(sessionId), title: 'asked' })
  assert.equal(answer?.ok, true, 'opened: ' + show(answer))
  return { reader, relayId: answer.relayId, taskId: answer.taskId }
}
/** Where DSH has `id`: `[in memory, stored, cached]`. */
async function whereIs(id) { const { live, stored, cached } = await W.h.call('everywhere'); return [live, stored, cached].map((ids) => ids.includes(id)) }
const NOWHERE = [false, false, false]
/** DSH comes to have nothing of `id`, and nothing of it comes back. */
async function gone(id, what) {
  let where
  assert.ok(await until(async () => { where = await whereIs(id); return show(where) === show(NOWHERE) }, WAIT.changeMs, WAIT.pollMs), `${what}: still [in memory, stored, cached] ${show(where)}`)
  await sleep(WAIT.quietMs)
  assert.deepEqual(await whereIs(id), NOWHERE, what + ': came back')
}
const textsIn = (events) => events.filter(({ type }) => type === DSH.user || type === DSH.assistant).map(({ data }) => (data.content ?? data.message.content).map(({ text }) => text).join('\n'))

caseTest('WSS-ST-01', 'made, appended to, left', 'a session a page opens is a side session of DSH under main\'s, with the record\'s title and words, stored and appended to while it is shown; when the page leaves, DSH has nothing of it: not in memory, not on disk, not in its projection cache', OPTIONS, async (t) => {
  const { reader, relayId, taskId } = await opened(t, FIRST)
  assert.ok(relayId.startsWith(idPrefix), relayId)
  const header = await W.h.call('header', { sessionId: relayId })
  assert.deepEqual([header.origin, header.parentSession, taskId], [DSH.side, W.main, null])
  assert.ok(path.isAbsolute(header.cwd), header.cwd)
  assert.equal(await W.h.call('titleOf', { sessionId: relayId }), books[FIRST].title)
  const events = () => W.h.call('pageEvents', { sessionId: relayId })
  assert.deepEqual(textsIn(await events()), ['do it', 'on it'])
  assert.ok(await until(() => W.fake.openStreams(recordUri(FIRST)).length === 1, WAIT.changeMs, WAIT.pollMs), 'harness: followed')
  books[FIRST].say('done')
  W.fake.pushUpdated(recordUri(FIRST))
  assert.ok(await until(async () => textsIn(await events()).length === 3, WAIT.changeMs, WAIT.pollMs), 'appended: ' + show(textsIn(await events())))
  assert.deepEqual(textsIn(await events()), ['do it', 'on it', 'done'])
  assert.deepEqual(await whereIs(relayId), [true, true, true], 'precondition: DSH has it in memory, stored and cached')
  assert.equal((await leave(reader)).ok, true)
  await gone(relayId, 'left')
})

caseTest('WSS-EP-02', 'read back from the disk', 'DSH reads a relayed session back from its own store, with the words the page shows', OPTIONS, async (t) => {
  const { relayId } = await opened(t, FIRST)
  assert.deepEqual(textsIn(await W.h.call('logEvents', { sessionId: relayId })), textsIn(await W.h.call('pageEvents', { sessionId: relayId })))
})

caseTest('WSS-EG-02', 'words while a call runs', 'a session whose call still runs while it says more, an order DSH\'s reader of stored logs refuses, is shown whole all the same, and when the page leaves DSH has nothing of it', OPTIONS, async (t) => {
  const { reader, relayId } = await opened(t, SECOND)
  const events = await W.h.call('pageEvents', { sessionId: relayId })
  assert.deepEqual(textsIn(events).filter(Boolean), ['do it', 'on it', 'meanwhile'])
  assert.equal(events.filter(({ type }) => type === DSH.call).length, 1)
  await leave(reader)
  await gone(relayId, 'left')
})

caseTest('WSS-DT-01', 'a prompt to it', 'DSH refuses any prompt to a relayed session while it is shown and knows no such session after; no agent and no model request ever comes of it', OPTIONS, async (t) => {
  const { reader, relayId } = await opened(t, FIRST)
  const refusedPrompt = async (code) => {
    const { ok, code: told, agent, requests, message } = await W.h.call('prompt', { sessionId: relayId, text: 'fbtest prompt' })
    assert.deepEqual([ok, told, agent, requests], [false, code, false, 0], message)
  }
  await refusedPrompt(DSH.held)
  await leave(reader)
  await gone(relayId, 'left')
  await refusedPrompt(DSH.notFound)
})

caseTest('WSS-DT-02', 'held by a task', 'a session a task holds hangs under that task\'s session and answers its task', OPTIONS, async (t) => {
  const { sessionId: session } = await W.h.call('create')
  await W.h.call('holdTask', { taskId: TASK, session })
  try {
    const { reader, relayId, taskId } = await opened(t, SECOND)
    assert.deepEqual([taskId, (await W.h.call('header', { sessionId: relayId })).parentSession], [TASK, session])
    await leave(reader)
    await gone(relayId, 'left')
    assert.notEqual(await W.h.call('header', { sessionId: session }), null, 'the task\'s own session stays')
  } finally { await W.h.call('dropTask') }
})

caseTest('WSS-EP-01', 'the topic', 'the owner\'s page stream carries the relayed session under the topic, and an empty topic once it is left', OPTIONS, async (t) => {
  const { topic: TOPIC, frame: FRAME } = SEAM_PAGE_STREAM.field
  const probe = await JsonSseProbe.world(W.h, SEAM_PAGE_STREAM.route)
  const last = (messages) => messages.filter((message) => message[TOPIC] === SEAM_PAGE_STREAM.topic.workSession).at(-1)?.[FRAME]
  try {
    const { reader, relayId } = await opened(t, FIRST)
    assert.ok(await probe.wait((messages) => last(messages)?.[relayId] !== undefined), show(last(probe.messages)))
    const { target, ...shown } = last(probe.messages)[relayId]
    assert.equal(typeof target, 'string')
    assert.deepEqual(shown, { ...sourceOf(FIRST), taskId: null, agent: null, state: books[FIRST].state, code: null, pending: [] })
    await leave(reader)
    assert.ok(await probe.wait((messages) => show(last(messages)) === '{}'), show(last(probe.messages)))
  } finally { await probe.close() }
})

caseTest('WSS-DT-03', 'who asks, and how', 'the route answers the owner\'s POST alone: without the owner\'s cookie, from another origin, or by another method nothing is opened', OPTIONS, async (t) => {
  const body = { action: ACTION.open, reader: 'r-stranger', ...sourceOf(FIRST), title: '' }
  const reads = W.fake.reads.length
  for (const [what, options] of [
    ['no cookie', { method: HTTP.post, body, cookie: false }], ['another origin', { method: HTTP.post, body, headers: { origin: 'https://example.org' } }],
    ['GET', { method: HTTP.get }], ['PUT', { method: HTTP.put, body }],
  ]) {
    const { status, json } = await W.h.request(ROUTE, options)
    assert.ok(status >= 400 && status < 500 && json?.ok !== true, `${what}: ${status}`)
  }
  assert.equal(W.fake.reads.length, reads)
  assert.deepEqual((await W.h.call('everywhere')).live.filter((id) => id.startsWith(idPrefix)), [])
})

caseTest('WSS-EG-01', 'a title DSH takes for empty', 'a work session whose title is only characters DSH strips leaves nothing in DSH once its page left', OPTIONS, async (t) => {
  const reader = 'r-' + ++page
  const answer = await ask({ action: ACTION.open, reader, ...sourceOf(BLANK), title: 'asked' })
  await leave(reader)
  let left
  assert.ok(await until(async () => {
    const { live, stored } = await W.h.call('everywhere')
    left = [...new Set([...live, ...stored])].filter((id) => id.startsWith(idPrefix))
    return left.length === 0
  }, WAIT.changeMs, WAIT.pollMs), 'left behind: ' + show(left) + ', the opening answered ' + show(answer))
})

caseTest('WSS-ST-02', 'a crash and the next start', 'relayed sessions a killed DSH left are deleted at the next start, from the cache too; main\'s, an ordinary one and one whose id only looks alike stay; opened again, a session is read anew', OPTIONS, async (t) => {
  const { cwd } = await W.h.call('info')
  const { sessionId: ordinary } = await W.h.call('create')
  const lookalike = await W.h.call('createNamed', { sessionId: idPrefix.slice(0, -1) + 'shop-fbtest', cwd })
  assert.ok(!lookalike.startsWith(idPrefix) && lookalike.startsWith(idPrefix.slice(0, -1)), 'harness: ' + lookalike)
  for (const sessionId of [ordinary, lookalike]) await W.h.call('turn', { sessionId })
  const ours = [(await opened(t, FIRST)).relayId, (await opened(t, SECOND)).relayId]
  const stored = async (id) => (await whereIs(id))[1]
  for (const id of [W.main, ordinary, lookalike, ...ours]) assert.ok(await until(() => stored(id), WAIT.changeMs, WAIT.pollMs), 'precondition: stored: ' + id)
  await W.h.kill()
  await restarted()
  for (const id of ours) await gone(id, 'after the next start')
  for (const id of [W.main, ordinary, lookalike]) assert.ok(await stored(id), 'deleted too: ' + id)
  assert.ok(textsIn(await W.h.call('logEvents', { sessionId: ordinary })).length > 0, 'its words stay')
  await W.h.call('holdTask', { taskId: TASK, session: ordinary })
  t.after(() => W.h.call('dropTask'))
  const { reader, relayId } = await opened(t, FIRST)
  assert.deepEqual([relayId, textsIn(await W.h.call('pageEvents', { sessionId: relayId }))], [ours[0], ['do it', 'on it', 'done']])
  assert.deepEqual(await ask({ action: ACTION.keep, reader: 'r-1' }), { ok: false, code: REFUSAL.closed }, 'a page from before')
  await leave(reader)
  await gone(relayId, 'left')
})

caseTest('WSS-ST-03', 'before main\'s session is open', 'after a start, before main\'s session is opened, a session no task holds opens all the same, with its words, and has no parent; when the page leaves, DSH has nothing of it', OPTIONS, async (t) => {
  await W.h.stop()
  await restarted()
  assert.equal(await W.h.call('managerId'), null, 'precondition: main\'s session is not open')
  const { reader, relayId } = await opened(t, FIRST)
  const header = await W.h.call('header', { sessionId: relayId })
  assert.deepEqual([header.origin, header.parentSession], [DSH.side, undefined])
  assert.ok(path.isAbsolute(header.cwd), header.cwd)
  assert.ok(textsIn(await W.h.call('pageEvents', { sessionId: relayId })).includes('do it'))
  assert.equal(await W.h.call('managerId'), null, 'opening it did not open main\'s')
  await leave(reader)
  await gone(relayId, 'left')
})
