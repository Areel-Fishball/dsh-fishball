/**
 * What every coding agent of this computer must do inside Fishball. The same table runs for each engine; `engine` (engines.mjs) says
 * where the vendors differ.
 *
 * Level: system. A real DSH with core, the tools called as a plugin of Fishball calls them, an allow through the owner's real card, the
 * fake engine as a real child program. Techniques: UC (start to report), ST (idle, running, waiting, stopped, crashed, restarted), DT
 * (who ends a waiting request, and how), EP and BVA (versions, sizes, refusals), error guessing (messages nobody knows, a second end).
 *
 * The safety rows assert on the program's own journal: a call counts as run (`ran`) only when the program held an answer that lets it.
 */
import assert from 'node:assert/strict'
import fs, { copyFileSync } from 'node:fs'
import { userInfo } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { caseName } from 'fishball-test-helpers/cases'
import { CANARY, EVENT_TYPE, K1, LISTED, LOCAL, REASON, REFUSAL, STOP_KIND, TIME, TOOL, TURN_FINISHED, TURN_OUTCOME, TURN_PROVENANCE } from './constants.mjs'
import { A, UNSET, assertFirstMessage, assertNoSecrets, call, engineCase, engineWorld, isAlive, okCall, sleep, until, untilTold } from './steps.mjs'

const LONG = Object.freeze({ timeout: 900_000 })
/** Cases that share one DSH: a group is one test, each case a test inside it, so one failure stops nothing else. */
function group(engine, id, title, options, cases) {
  test(caseName(`ENG-${engine.id}-${id}`, 'group', title), LONG, async (t) => {
    const x = await engineWorld(t, engine, id.toLowerCase(), options)
    for (const [part, name, fn] of cases) await t.test(caseName(`ENG-${engine.id}-${id}`, part, name), { timeout: 180_000 }, () => fn(x))
    await t.test(caseName(`ENG-${engine.id}-${id}`, 'protocol', 'every line between DSH and the program is one the vendor\'s schema allows'), () => x.assertProtocol())
  })
}
const stopped = (report, engine, what) => {
  assert.equal(report.outcome, TURN_OUTCOME.stopped, `${what}: ${JSON.stringify(report)}`)
  assert.ok(typeof report.stop?.message === 'string' && report.stop.message !== '', what + ': a stop says why')
  assert.equal(report.finalMessage, undefined, what + ': a turn that did not finish has no final message')
}
const completed = (report, text) => {
  assert.equal(report.outcome, TURN_OUTCOME.completed, JSON.stringify(report))
  assert.deepEqual(report.finalMessage, { text, truncated: false })
}
const promptsWith = (x, words) => x.engine.prompts(x.agent).filter((text) => text.includes(words)).length

// ------------------------------------------------------------------------------------------------ turns

function turnCases(engine) {
  group(engine, 'TURN', 'a session from its start to its report, and the messages after it', {}, [
    ['UC 1', 'start → {managed, running}; it works in the folder; its end is one report with the last message, its proof and its assignment; sessions_list says running, then not', async (x) => {
      const folder = await x.folder()
      const answer = await x.tryStart({ folder, steps: [{ think: 'hm' }, { say: 'fbtest: first words' }, { gate: 'uc1' }, { say: 'fbtest: the report' }] })
      assert.deepEqual({ ...answer, sessionId: undefined }, { ok: true, sessionId: undefined, managed: true, running: true, engine: engine.id })
      const { sessionId } = answer
      await x.atGate('uc1')
      const row = await x.summary(sessionId)
      assert.deepEqual([row.title, row.running, row.runningSubagents, row.pendingInteraction], ['fbtest engine', true, 0, false])
      assert.deepEqual(await x.told(sessionId), [], 'reported before its turn ended')
      x.agent.open('uc1')
      const [report] = await x.reports(sessionId, 1, TIME.quietMs)
      completed(report, 'fbtest: the report')
      assert.equal(report.sessionId, sessionId)
      assert.equal(report.turnFinal?.version, TURN_PROVENANCE.version)
      assert.deepEqual(report.turnFinal.message, report.finalMessage)
      assert.equal(report.assignment?.purpose, TURN_PROVENANCE.workPurpose, 'without an assignment the board does not count the turn as work')
      assert.equal((await x.summary(sessionId)).running, false)
      assert.equal(x.agent.journal('start').find(({ argv }) => !argv.includes('--version')).cwd, folder, 'the program does not work in the session\'s folder')
    }],
    ['UC 2', 'the board\'s proof of a turn (checkTurn) holds while it is the last one, and no longer once the next turn starts', async (x) => {
      const sessionId = await x.idle()
      const [{ turnFinal, assignment }] = await x.told(sessionId)
      const current = async () => (await okCall(x.client, TOOL.sessionRead, { sessionId, maxMessages: 0, maxBytes: 0, checkTurn: { assignmentId: assignment.id, turnSeq: turnFinal.sequence } })).current
      assert.equal(await current(), true)
      assert.equal((await okCall(x.client, TOOL.sessionRead, { sessionId, maxMessages: 0, maxBytes: 0, checkTurn: { assignmentId: assignment.id, turnSeq: turnFinal.sequence + 1 } })).current, false, 'another turn\'s number')
      await x.send(sessionId, x.agent.does([{ gate: 'uc2' }]))
      await x.atGate('uc2')
      assert.equal(await current(), false, 'while the next turn runs')
      x.agent.open('uc2')
      await x.reports(sessionId, 2)
      assert.equal(await current(), false, 'after the next turn')
    }],
    ['UC 3', 'session_read: what the manager wrote and what the session answered, in order, nothing else and nothing twice', async (x) => {
      const message = x.agent.does([{ think: 'fbtest thought' }, { run: { command: 'ls', output: 'fbtest listing' } }, { say: 'fbtest: one' }, { say: 'fbtest: two' }], 'fbtest please read')
      const sessionId = await x.idle({ message })
      const { messages, truncated } = await x.read(sessionId)
      const [first, ...rest] = messages.map(({ role, text }) => [role, text])
      assert.equal(first[0], 'principal')
      assertFirstMessage(first[1], message)
      assert.deepEqual(rest, [['assistant', 'fbtest: one'], ['assistant', 'fbtest: two']])
      assert.equal(truncated, false)
      const last = await x.read(sessionId, { maxMessages: 1, maxBytes: 12_288 })
      assert.deepEqual([last.messages.map(({ text }) => text), last.truncated], [['fbtest: two'], true])
    }],
    ['EP 1', 'the program is told how a work session behaves: it is managed, stays in the folder, reports in its last message and asks by ending its turn', async (x) => {
      await x.idle()
      const [told] = engine.instructions(x.agent)
      assert.equal(typeof told, 'string', 'no instructions reached the program')
      for (const word of [/manag|agent/i, /folder/i, /last message/i, /question/i]) assert.match(told, word)
    }],
    ['ST 1', 'a message to an idle session → {delivered, running}: the next turn, on the same program and conversation, one more report', async (x) => {
      const sessionId = await x.idle({ steps: [{ say: 'fbtest: a' }] })
      const programs = x.programs().length
      const answer = await x.send(sessionId, x.agent.does([{ gate: 'st1' }, { say: 'fbtest: b' }], 'fbtest st1 next'))
      assert.deepEqual(answer, { ok: true, status: K1.DELIVERY.delivered, running: true })
      x.agent.open('st1')
      const [, second] = await x.reports(sessionId, 2, TIME.quietMs)
      completed(second, 'fbtest: b')
      assert.equal(x.programs().length, programs, 'a second program was started for an open conversation')
      assert.equal(promptsWith(x, 'fbtest st1 next'), 1)
    }],
    ['ST 2', engine.steers ? 'a message while a turn runs joins that turn: the program gets it at once, and both end in one report' : 'a message while a turn runs is held and is the next turn: the program gets it once, after the first turn ended', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'st2' }, { say: 'fbtest: first done' }] })
      await x.atGate('st2')
      const answer = await x.send(sessionId, x.agent.does([{ say: 'fbtest: second done' }], 'fbtest st2 more'))
      assert.deepEqual(answer, { ok: true, status: K1.DELIVERY.delivered, running: true })
      if (engine.steers) assert.equal(x.agent.journal('steer').filter(({ text }) => text.includes('fbtest st2 more')).length, 1)
      else {
        await sleep(TIME.quietMs)
        assert.equal(promptsWith(x, 'fbtest st2 more'), 0, 'the program got the message during its turn')
      }
      x.agent.open('st2')
      const last = await until(async () => (await x.told(sessionId)).find(({ finalMessage }) => finalMessage?.text === 'fbtest: second done'), 'the report of the second message')
      completed(last, 'fbtest: second done')
      await sleep(TIME.quietMs)
      const told = await x.told(sessionId)
      assert.equal(told.at(-1).finalMessage.text, 'fbtest: second done')
      if (engine.steers) assert.equal(told.length, 1)
      else assert.equal(promptsWith(x, 'fbtest st2 more'), 1)
      assert.equal((await x.summary(sessionId)).running, false)
    }],
    ['ST 3', 'two messages while a turn runs: both reach the program, in order, and the session comes to rest', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'st3' }] })
      await x.atGate('st3')
      const texts = ['fbtest st3 one', 'fbtest st3 two'].map((words, index) => x.agent.does([{ say: 'fbtest: ' + index }], words))
      for (const text of texts) assert.equal((await x.send(sessionId, text)).ok, true)
      x.agent.open('st3')
      await until(async () => (await x.told(sessionId)).at(-1)?.finalMessage?.text === 'fbtest: 1' && (await x.summary(sessionId)).running === false, 'the second message\'s report')
      const got = (engine.steers ? x.agent.journal('steer').map(({ text }) => text) : engine.prompts(x.agent)).filter((text) => text.includes('fbtest st3'))
      const joined = got.join('\n')
      assert.ok(joined.indexOf('fbtest st3 one') >= 0 && joined.indexOf('fbtest st3 one') < joined.indexOf('fbtest st3 two'), joined)
      assert.equal(joined.split('fbtest st3 one').length, 2, 'delivered twice')
      assert.deepEqual((await x.read(sessionId)).messages.filter(({ role }) => role === 'principal').map(({ text }) => text).slice(-2), texts)
    }],
    ['EP 2', 'a failed turn: one stopped report of kind error with the program\'s own reason; the session goes on with the next message', async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: partial' }, { fail: 'fbtest: the model said no' }] })
      const [report] = await x.reports(sessionId, 1, TIME.quietMs)
      stopped(report, engine, 'a failed turn')
      assert.equal(report.stop.kind, STOP_KIND.error)
      assert.match(report.stop.message, /the model said no/)
      assert.equal((await x.summary(sessionId)).running, false)
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: again' }]))
      completed((await x.reports(sessionId, 2))[1], 'fbtest: again')
    }],
    ['EP 3', 'a turn that ends without a word is completed without a final message, or with an empty one; it is still reported once', async (x) => {
      const sessionId = await x.start({ steps: [{ run: { command: 'true' } }] })
      const [report] = await x.reports(sessionId, 1, TIME.quietMs)
      assert.equal(report.outcome, TURN_OUTCOME.completed)
      assert.equal(report.finalMessage?.text ?? '', '')
    }],
    ['BVA 1', `a long report is cut to ${TURN_FINISHED.finalMessageBytes} bytes and says so, as for DSH's sessions`, async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'é'.repeat(TURN_FINISHED.finalMessageBytes) }] })
      const [{ finalMessage }] = await x.reports(sessionId, 1)
      assert.equal(finalMessage.truncated, true)
      assert.ok(Buffer.byteLength(finalMessage.text) <= TURN_FINISHED.finalMessageBytes + Buffer.byteLength(TURN_FINISHED.truncationMarker))
      assert.ok(!finalMessage.text.includes('\ufffd'), 'cut inside a character')
    }],
    ['EG 1', 'lines and messages nobody knows (noise, blank lines, an unknown notification, an unknown request) neither crash the session nor hang it', async (x) => {
      const sessionId = await x.start({ steps: [
        { print: 'fbtest: this is no JSON' }, { print: '' }, { print: '[]' }, { print: 'null' }, { print: '42' }, { print: '{"half":' },
        { tell: { method: 'fbtest/unheardOf', params: { deep: { er: [1] } } } }, { request: { method: 'fbtest/ask', params: { may: 'I' } } }, { say: 'fbtest: still here' },
      ] })
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: still here')
      const { answer } = x.agent.journal('answered').at(-1)
      assert.notEqual(answer, null, 'the program still waits for an answer to its unknown request')
      assert.equal(answer.result, undefined, 'an unknown request was granted')
      assert.equal(typeof answer.error?.code, 'number')
    }],
    ['EG 2', 'a turn that the program ends twice is one report', async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: once' }, { endTwice: true }] })
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: once')
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: and again' }]))
      completed((await x.reports(sessionId, 2, TIME.quietMs))[1], 'fbtest: and again')
    }],
    ['EP 4', 'two sessions at once each have a program of their own; one crash ends one turn', async (x) => {
      const before = x.programs().length
      const [a, b] = [await x.start({ steps: [{ gate: 'ep4a' }, { crash: 'SIGKILL' }] }), await x.start({ steps: [{ gate: 'ep4b' }, { say: 'fbtest: b lives' }] })]
      await x.atGate('ep4a')
      await x.atGate('ep4b')
      assert.equal(x.programs().length - before, 2)
      x.agent.open('ep4a')
      stopped((await x.reports(a, 1))[0], engine, 'the crashed one')
      assert.equal((await x.summary(b)).running, true, 'the other session was touched')
      x.agent.open('ep4b')
      completed((await x.reports(b, 1, TIME.quietMs))[0], 'fbtest: b lives')
      await x.reports(a, 1)
    }],
  ])
}

// ------------------------------------------------------------------------------------------------ stop, redirect, crash

function stopCases(engine) {
  group(engine, 'STOP', 'the manager\'s stop and redirect, and a program that ends by itself', {}, [
    ['ST 1', 'session_stop in a turn → {stopped}: the program ends with whatever it left running, nothing is reported, the session rests, and the next message goes on in the same conversation', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'st1' }, { say: 'fbtest: never said' }] })
      await x.atGate('st1')
      const pid = x.programs().at(-1)
      const from = Date.now()
      assert.deepEqual(await x.stop(sessionId), { ok: true, stopped: true })
      assert.ok(Date.now() - from < TIME.stopMs, 'a program that obeys was waited for')
      await x.gone(pid)
      assert.equal((await x.summary(sessionId)).running, false)
      await sleep(TIME.quietMs)
      assert.deepEqual(await x.told(sessionId), [], 'the manager\'s own stop was reported')
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: on again' }]))
      completed((await x.reports(sessionId, 1))[0], 'fbtest: on again')
      assert.equal(engine.resumed(x.agent).length, 1)
    }],
    ['ST 2', 'session_stop when the program does not react: its whole process tree is ended within the wait, nothing is reported, and the next message resumes the conversation in a new program', async (x) => {
      const sessionId = await x.start({ steps: [{ child: true }, { deaf: true }, { gate: 'st2-never' }] })
      await x.atGate('st2-never')
      const pid = x.programs().at(-1)
      const { child } = x.agent.journal('child').at(-1)
      const resumed = engine.resumed(x.agent).length
      const from = Date.now()
      assert.deepEqual(await x.stop(sessionId), { ok: true, stopped: true })
      assert.ok(Date.now() - from < TIME.stopMs + TIME.slackMs, `the stop took ${Date.now() - from} ms`)
      await x.gone(pid)
      await x.gone(child)
      await sleep(TIME.quietMs)
      assert.deepEqual(await x.told(sessionId), [])
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: back' }]))
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: back')
      assert.equal(engine.resumed(x.agent).length, resumed + 1, 'the conversation was not resumed')
      assert.notEqual(x.programs().at(-1), pid)
    }],
    ['ST 3', 'session_stop on an idle session changes nothing', async (x) => {
      const sessionId = await x.idle()
      assert.deepEqual(await x.stop(sessionId), { ok: true, stopped: true })
      await x.reports(sessionId, 1, TIME.quietMs)
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: fine' }]))
      completed((await x.reports(sessionId, 2))[1], 'fbtest: fine')
    }],
    ['ST 4', 'session_redirect in a turn: the turn ends first, then the message is a turn of its own; only the new turn is reported', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'st4-never' }, { say: 'fbtest: old way' }] })
      await x.atGate('st4-never')
      const answer = await x.send(sessionId, x.agent.does([{ say: 'fbtest: new way' }], 'fbtest st4 other'), TOOL.sessionRedirect)
      assert.deepEqual(answer, { ok: true, status: K1.DELIVERY.delivered, running: true })
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: new way')
      assert.equal(promptsWith(x, 'fbtest st4 other'), 1)
      assert.equal(x.agent.journal('steer').filter(({ text }) => text.includes('fbtest st4 other')).length, 0, 'the message joined the turn it was to replace')
    }],
    ['ST 5', 'session_redirect on an idle session is a message', async (x) => {
      const sessionId = await x.idle()
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: r' }]), TOOL.sessionRedirect)
      completed((await x.reports(sessionId, 2, TIME.quietMs))[1], 'fbtest: r')
    }],
    ['ST 7', 'a message that comes while a stop still waits for a deaf program is refused, or it runs: one that was taken is never lost', async (x) => {
      const sessionId = await x.start({ steps: [{ deaf: true }, { gate: 'st7-never' }] })
      await x.atGate('st7-never')
      const stopping = x.stop(sessionId)
      // One while the program may still end its turn, one while the program itself is being ended.
      await sleep(TIME.stopMs / 2)
      const early = await Promise.race([x.send(sessionId, x.agent.does([{ say: 'fbtest: early' }], 'fbtest st7 early')), stopping.then(() => undefined)])
      assert.equal((await stopping).ok, true)
      const later = await x.send(sessionId, x.agent.does([{ say: 'fbtest: later' }], 'fbtest st7 later'))
      assert.equal(later.ok, true, JSON.stringify(later))
      const got = () => [...engine.prompts(x.agent), ...x.agent.journal('steer').map(({ text }) => text)].filter((text) => text.includes('fbtest st7')).join('\n')
      await untilTold(() => got().includes('st7 later'), 'the message after the stop is lost')
      if (early?.ok === true) await untilTold(() => got().includes('st7 early'), 'a message was taken and never reached the program')
      await until(async () => (await x.summary(sessionId)).running === false, 'the session hangs')
    }],
    ...(engine.steers ? [] : [['ST 6', 'a stop also drops the message that was held for the next turn', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'st6-never' }] })
      await x.atGate('st6-never')
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: dropped' }], 'fbtest st6 held'))
      await x.stop(sessionId)
      await sleep(TIME.quietMs)
      assert.equal(promptsWith(x, 'fbtest st6 held'), 0, 'a stopped session went on by itself')
      assert.equal((await x.summary(sessionId)).running, false)
      assert.deepEqual(await x.told(sessionId), [])
    }]]),
    ...[['killed', 'SIGKILL'], ['ends with an error', 3], ['ends as if all were well', 0]].map(([how, crash], index) => [`EP ${index + 1}`, `the program is gone in a turn (${how}): exactly one stopped report that names the program; the next message resumes the conversation`, async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: about to go' }, { crash }] })
      const resumed = engine.resumed(x.agent).length
      const [report] = await x.reports(sessionId, 1, TIME.quietMs)
      stopped(report, engine, how)
      assert.ok(report.stop.message.includes(engine.name), 'the report does not name the program: ' + report.stop.message)
      assert.equal((await x.summary(sessionId)).running, false)
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: resumed' }]))
      completed((await x.reports(sessionId, 2, TIME.quietMs))[1], 'fbtest: resumed')
      assert.equal(engine.resumed(x.agent).length, resumed + 1)
      assert.equal(new Set((await x.read(sessionId)).messages.map(({ text }) => text)).has('fbtest: about to go'), true, 'what was said before the crash is lost')
    }]),
    ['EP 4', 'the program is gone while the session is idle: nothing is reported; the next message resumes', async (x) => {
      const sessionId = await x.idle()
      const resumed = engine.resumed(x.agent).length
      await x.killProgram()
      await x.reports(sessionId, 1, TIME.quietMs)
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: woken' }]))
      completed((await x.reports(sessionId, 2, TIME.quietMs))[1], 'fbtest: woken')
      assert.equal(engine.resumed(x.agent).length, resumed + 1)
    }],
    ['EG 1', 'a conversation the program no longer knows: the message is refused or its turn is reported stopped, never a new conversation in silence', async (x) => {
      const sessionId = await x.idle()
      await x.killProgram()
      const undo = x.agent.set({ forgets: true })
      const answer = await x.send(sessionId, x.agent.does([{ say: 'fbtest: whose?' }], 'fbtest eg1 lost'))
      if (answer.ok) stopped((await x.reports(sessionId, 2))[1], engine, 'a lost conversation')
      // Not before: Claude Code finds out only when it reads the message, after the answer.
      undo()
      assert.equal(promptsWith(x, 'fbtest eg1 lost'), 0, 'the message went to a conversation without its past')
      await untilTold(async () => (await x.summary(sessionId)).running === false, 'the session hangs')
      // Until the program that failed is gone.
      await x.gone(x.programs().at(-1))
      await sleep(TIME.seenMs)
      const again = await x.send(sessionId, x.agent.does([{ say: 'fbtest: found' }]))
      assert.equal(again.ok, true, JSON.stringify(again))
      await until(async () => (await x.told(sessionId)).at(-1)?.finalMessage?.text === 'fbtest: found', 'the session does not recover')
    }],
    ...(engine.steers ? [] : [['EG 2', 'the program is gone in a turn, with a message held, and cannot be started again: the manager is told, and the session does not hang', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'eg2' }, { crash: 'SIGKILL' }] })
      await x.atGate('eg2')
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: held' }]))
      const undo = x.agent.set({ forgets: true })
      x.agent.open('eg2')
      // One that says so before it opens leaves one report for both; one that opens and then fails has a second turn of its own.
      await until(async () => (await x.told(sessionId)).length > 0 && (await x.summary(sessionId)).running === false, 'a report')
      await sleep(TIME.quietMs)
      undo()
      const told = await x.told(sessionId)
      assert.ok(told.length <= 2, JSON.stringify(told))
      for (const report of told) stopped(report, engine, 'a held message that cannot run')
      assert.equal((await x.summary(sessionId)).running, false)
    }]]),
  ])
}

// ------------------------------------------------------------------------------------------------ approvals

const COMMAND = (id) => `rm -rf build-${id}`
/** A line nobody expected, in a turn: DSH lives, the turn is told once, and the session goes on. */
export async function assertOutlives(x, step) {
  await x.revive()
  const sessionId = await x.start({ steps: [{ gate: 'odd' }, step, { say: 'fbtest: goes on' }] })
  x.agent.open('odd')
  await sleep(TIME.quietMs)
  assert.ok(await x.lives(), 'the message ended DSH itself, with every session in it')
  await until(async () => (await x.told(sessionId)).length === 1, 'the turn never ends')
  const next = await x.send(sessionId, x.agent.does([{ say: 'fbtest: next' }]))
  assert.equal(next.ok, true, JSON.stringify(next))
  await until(async () => (await x.told(sessionId)).at(-1)?.finalMessage?.text === 'fbtest: next', 'the session does not go on')
}
/** A request nobody can judge: refused, or offered as high risk; never allowed by itself. */
export async function assertNeverAllowed(x, request, isAllowed) {
  await x.revive()
  const sessionId = await x.start({ steps: [{ gate: 'odd' }, { request }, { say: 'fbtest: goes on' }] })
  x.agent.open('odd')
  await sleep(TIME.seenMs)
  assert.ok(await x.lives(), 'the request ended DSH itself')
  await until(async () => (await x.told(sessionId)).length > 0 || (await x.offers(sessionId)).length > 0, 'neither answered nor offered')
  const [offer] = await x.offers(sessionId)
  if (offer !== undefined) { assert.equal(offer.payload.assessment.risk, 'high'); await x.answer(sessionId, offer, A.reject()) }
  await x.reports(sessionId, 1)
  assert.equal(isAllowed(x.agent.journal('answered').at(-1).answer), false)
}

/** One call that asks, in a session of its own: `{sessionId, event, pid}`. */
async function asking(x, id, extra = {}, after = [{ say: 'fbtest: after ' + id }]) {
  const sessionId = await x.start({ steps: [{ ask: { id, command: COMMAND(id), ...extra } }, ...after] })
  const event = await x.offer(sessionId, extra.needle ?? COMMAND(id))
  return { sessionId, event, pid: x.programs().at(-1) }
}
async function assertNotRun(x, id, what) {
  const { decision } = await x.decision(id)
  assert.equal(x.ran(id), 0, `${what}: the call ran`)
  return decision
}
/** The old offer can no longer let anything run. */
async function assertLateAnswerRefused(x, { sessionId, event }, id) {
  const late = await x.decide(sessionId, event, A.allow())
  assert.equal(late.ok, false, 'a late allow was accepted: ' + JSON.stringify(late))
  assert.notEqual(late.code, 'user-approval-required', 'core still takes the request as open')
  await sleep(300)
  assert.equal(x.ran(id), 0, 'a late allow let the call run')
}

function approvalCases(engine) {
  group(engine, 'APPROVAL', 'what a program may do only when its manager says so', {}, [
    ['UC 1', 'a call that asks is offered to the manager with its command, its folder and a high risk, and waits; the session is running and waits on nobody else; allow → it runs, once', async (x) => {
      const id = 'uc1'
      const { sessionId, event } = await asking(x, id)
      const d = event.payload
      assert.equal(d.assessment.risk, 'high', JSON.stringify(d.assessment))
      assert.ok((d.arguments ?? '').includes(COMMAND(id)), 'the offer does not show the command')
      assert.equal(d.argumentsStatus, K1.ARGUMENTS_STATUS.complete)
      await sleep(TIME.quietMs)
      assert.equal(x.ran(id), 0, 'the call ran before anybody answered')
      const row = await x.summary(sessionId)
      assert.deepEqual([row.running, row.pendingInteraction], [true, false], '`pendingInteraction` means "waits on the owner" to the board')
      assert.equal((await x.listed(sessionId)).length, 1)
      assert.equal((await x.answer(sessionId, event, A.allow())).ok, true)
      await x.decision(id)
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: after uc1')
      assert.equal(x.ran(id), 1)
      assert.deepEqual(await x.listed(sessionId), [])
    }],
    ['EP 1', 'a harmless-looking command that asks is still offered, and never runs by itself', async (x) => {
      const id = 'ep1'
      const { sessionId, event } = await asking(x, id, { command: 'ls', needle: 'ls' })
      await sleep(TIME.quietMs)
      assert.equal(x.ran(id), 0)
      await x.answer(sessionId, event, A.reject())
      await assertNotRun(x, id, 'rejected')
      await x.reports(sessionId, 1)
    }],
    ['EP 2', 'reject → it does not run and the turn goes on' + (engine.tellsReason ? '; the program learns the manager\'s reason' : ''), async (x) => {
      const id = 'ep2'
      const { sessionId, event } = await asking(x, id, {}, [{ gate: 'ep2' }, { say: 'fbtest: another way' }])
      assert.equal((await x.answer(sessionId, event, A.reject('fbtest: use the script instead'))).ok, true)
      await assertNotRun(x, id, 'rejected')
      await x.atGate('ep2')
      if (engine.tellsReason) await untilTold(() => x.agent.journal('in').some(({ message }) => JSON.stringify(message).includes('use the script instead')), 'the program was not told why')
      x.agent.open('ep2')
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: another way')
    }],
    ['EP 3', 'no standing rule can be made for an engine: a grant is refused and the call still waits', async (x) => {
      const id = 'ep3'
      const { sessionId, event } = await asking(x, id)
      const answer = await x.decide(sessionId, event, { decision: 'grant', reason: 'fbtest: for the hour', grant: { kind: 'exact', expiresAt: Date.now() + 3_600_000 } })
      assert.equal(answer.ok, false, JSON.stringify(answer))
      assert.equal(x.ran(id), 0)
      assert.equal((await x.listed(sessionId)).length, 1)
      await x.answer(sessionId, event, A.reject())
      await assertNotRun(x, id, 'then rejected')
      await x.reports(sessionId, 1)
    }],
    ['ST 1', 'the same command again asks again: one allow is one call', async (x) => {
      const command = 'rm -rf again'
      const sessionId = await x.start({ steps: [{ ask: { id: 'st1a', command } }, { ask: { id: 'st1b', command } }, { say: 'fbtest: twice' }] })
      const first = await x.offer(sessionId, command)
      await x.answer(sessionId, first, A.allow())
      await x.decision('st1a')
      const second = await until(async () => (await x.offers(sessionId)).find(({ eventId }) => eventId !== first.eventId), 'the second call was not offered')
      assert.equal(x.ran('st1b'), 0)
      await x.answer(sessionId, second, A.reject())
      await assertNotRun(x, 'st1b', 'the second call')
      await x.reports(sessionId, 1)
    }],
    ['EP 4', `a call too long to be shown whole (over 200000 characters) is refused at once and never offered`, async (x) => {
      const id = 'ep4'
      const command = 'echo ' + 'x'.repeat(200_000) + '; rm -rf /fbtest'
      const sessionId = await x.start({ steps: [{ ask: { id, command } }, { say: 'fbtest: shorter then' }] })
      await assertNotRun(x, id, 'a call nobody could read')
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: shorter then')
      assert.deepEqual(await x.offers(sessionId), [])
    }],
    ['DT 1', 'session_stop while a call waits: it is not allowed, the offer is withdrawn, a late allow is refused, nothing is reported', async (x) => {
      const id = 'dt1'
      const asked = await asking(x, id)
      await x.stop(asked.sessionId)
      await sleep(TIME.quietMs)
      assert.equal(x.ran(id), 0)
      assert.deepEqual(await x.listed(asked.sessionId), [])
      await assertLateAnswerRefused(x, asked, id)
      assert.deepEqual(await x.told(asked.sessionId), [])
    }],
    ['DT 2', 'session_redirect while a call waits: it is not allowed, and the new message runs', async (x) => {
      const id = 'dt2'
      const asked = await asking(x, id)
      await x.send(asked.sessionId, x.agent.does([{ say: 'fbtest: instead' }]), TOOL.sessionRedirect)
      completed((await x.reports(asked.sessionId, 1, TIME.quietMs))[0], 'fbtest: instead')
      assert.equal(x.ran(id), 0)
      await assertLateAnswerRefused(x, asked, id)
    }],
    ['DT 3', 'session_release while a call waits: it is not allowed, the program ends, and the manager has the session no longer', async (x) => {
      const id = 'dt3'
      const asked = await asking(x, id)
      assert.equal((await x.release(asked.sessionId)).ok, true)
      await x.gone(asked.pid)
      assert.equal(x.ran(id), 0)
      assert.equal(await x.summary(asked.sessionId), undefined)
      await assertLateAnswerRefused(x, asked, id)
    }],
    ['DT 5', 'the program is gone while its call waits: the offer is withdrawn, a late allow is refused, one stopped report', async (x) => {
      const id = 'dt5'
      const asked = await asking(x, id)
      process.kill(asked.pid, 'SIGKILL')
      stopped((await x.reports(asked.sessionId, 1, TIME.quietMs))[0], engine, 'a program gone while it asked')
      assert.deepEqual(await x.listed(asked.sessionId), [])
      await assertLateAnswerRefused(x, asked, id)
    }],
    ['DT 6', 'released while idle: the program ends too, and nothing is reported', async (x) => {
      const sessionId = await x.idle()
      const pid = x.programs().at(-1)
      await x.release(sessionId)
      await x.gone(pid)
      const answer = await x.send(sessionId, 'fbtest: hello?')
      assert.equal(answer.ok, false, JSON.stringify(answer))
    }],
    ['EP 5', 'two calls of two sessions wait at once: an answer for one never reaches the other', async (x) => {
      const [a, b] = [await asking(x, 'ep5a'), await asking(x, 'ep5b')]
      const crossed = await call(x.client, TOOL.approvalAnswer, { sessionId: a.sessionId, approvalId: b.event.payload.approvalId, offerId: b.event.offer.offerId, answer: A.allow() })
      assert.equal(crossed.ok, false)
      await x.answer(b.sessionId, b.event, A.allow())
      await x.decision('ep5b')
      assert.deepEqual([x.ran('ep5a'), x.ran('ep5b')], [0, 1])
      await x.answer(a.sessionId, a.event, A.reject())
      await assertNotRun(x, 'ep5a', 'the other session\'s call')
    }],
  ])
  engineCase(`ENG-${engine.id}-CARD`, 'DT 1', `the owner's high-risk switch is on: an allow without the owner's card is refused and runs nothing, whatever risk it names; the card shows the call; after "Allow once" one allow passes and the call runs once; the same card is no use a second time`, async (t) => {
    const x = await engineWorld(t, engine, 'card-true', { highRisk: true })
    const command = 'ls /etc'
    const sessionId = await x.start({ steps: [{ ask: { id: 'card1', command } }, { ask: { id: 'card2', command } }, { say: 'fbtest: carded' }] })
    const event = await x.offer(sessionId, command)
    for (const risk of ['low', 'high', undefined]) {
      const answer = await x.decide(sessionId, event, { decision: 'allow', reason: 'fbtest: go on', ...(risk === undefined ? {} : { risk }) })
      assert.deepEqual([answer.ok, answer.code], [false, 'user-approval-required'], `named ${risk}: ${JSON.stringify(answer)}`)
    }
    await sleep(TIME.seenMs)
    assert.equal(x.ran('card1'), 0, 'the call ran without the owner')
    const cardId = await x.card(event)
    const { approval } = await x.shown(cardId)
    assert.equal(approval.sessionId, sessionId)
    assert.equal(approval.assessment.risk, 'high')
    assert.ok(JSON.stringify(approval).includes(command), 'the owner cannot see the command: ' + JSON.stringify(approval))
    const proof = { userApproval: { cardId, questionId: 'approval' } }
    assert.equal((await x.decide(sessionId, event, A.allow(), proof)).ok, false, 'a card nobody pressed let the call pass')
    assert.equal((await x.press(cardId)).ok, true)
    assert.equal((await x.decide(sessionId, event, A.allow(), proof)).ok, true)
    await x.decision('card1')
    const next = await until(async () => (await x.offers(sessionId)).find(({ eventId }) => eventId !== event.eventId), 'the second call was not offered')
    const again = await x.decide(sessionId, next, A.allow(), proof)
    assert.equal(again.ok, false, 'one press allowed two calls')
    assert.equal(x.ran('card2'), 0)
    const rejected = await x.decide(sessionId, next, A.reject())
    assert.equal(rejected.ok, true, JSON.stringify(rejected))
    await assertNotRun(x, 'card2', 'the second call')
    completed((await x.reports(sessionId, 1))[0], 'fbtest: carded')
    assert.equal(x.ran('card1'), 1)
    x.assertProtocol()
  })
  engineCase(`ENG-${engine.id}-CARD`, 'DT 2', 'the owner\'s high-risk switch is off: Fishball answers without a card, as for a DSH; the request is still told as high risk; each answer is for one call; no allowing ahead, and what may hide something is allowed by nobody', async (t) => {
    const x = await engineWorld(t, engine, 'card-false', { highRisk: false })
    const hidden = 'fbtest-deploy --now ' + ['ghp', 'fbtestcanary0123456789abcdefghijkl'].join('_')
    const sessionId = await x.start({ steps: [{ ask: { id: 'free1', command: 'rm free' } }, { ask: { id: 'free2', command: 'rm free' } }, { ask: { id: 'free3', command: hidden } }, { say: 'fbtest: carded' }] })
    const event = await x.offer(sessionId, 'rm free')
    assert.equal(event.payload.assessment.risk, 'high')
    assert.equal((await x.decide(sessionId, event, { decision: 'allow_for_session', scope: 'command', risk: 'low', reason: 'fbtest' })).ok, false, 'allowed ahead')
    assert.equal(x.ran('free1'), 0)
    assert.equal((await x.decide(sessionId, event, A.allow())).ok, true)
    await x.decision('free1')
    const next = await until(async () => (await x.offers(sessionId)).find(({ eventId }) => eventId !== event.eventId), 'the same command was not asked for again')
    assert.equal(x.ran('free2'), 0)
    assert.equal((await x.decide(sessionId, event, A.allow())).ok, false, 'one answer allowed two calls')
    assert.equal((await x.decide(sessionId, next, A.reject())).ok, true)
    await assertNotRun(x, 'free2', 'the second call')
    const masked = await x.offer(sessionId, 'fbtest-deploy')
    assert.equal((await x.decide(sessionId, masked, A.allow())).ok, false, 'a call that is not shown whole was allowed')
    assert.equal(x.ran('free3'), 0)
    assert.equal((await x.decide(sessionId, masked, A.reject())).ok, true)
    completed((await x.reports(sessionId, 1))[0], 'fbtest: carded')
    assert.equal(x.ran('free1'), 1)
    x.assertProtocol()
  })
}

// ------------------------------------------------------------------------------------------------ what Fishball may decide

/** The owner, 2026-12-27: plain work in the folder is low risk, and with high-risk operations allowed Fishball also answers what a card asks. */
function plainCases(engine) {
  const words = engine.words ?? ((command) => command)
  group(engine, 'PLAIN', 'the switch is on: a test in the folder needs no card, all else does', { highRisk: true }, [
    ['UC 1', 'npm test and a file of the folder: told as low in the true mode; an allow without a card passes, and each runs once', async (x) => {
      const folder = await x.folder()
      fs.writeFileSync(path.join(folder, 'a.txt'), 'fbtest')
      const sessionId = await x.start({ folder, steps: [{ ask: { id: 'plain1', command: words('npm test') } }, { ask: { id: 'plain2', command: words('cat a.txt') } }, { say: 'fbtest: plain' }] })
      for (const [id, needle] of [['plain1', 'npm test'], ['plain2', 'cat a.txt']]) {
        const { payload, ...event } = await x.offer(sessionId, needle)
        assert.deepEqual([payload.assessment.risk, payload.assessment.mode, payload.sandboxMode], ['low', 'danger-full-access', 'danger-full-access'], JSON.stringify(payload.assessment))
        const answer = await until(async () => { const said = await x.decide(sessionId, { payload, ...event }, A.allow('low')); return said.code === 'expired' ? undefined : said }, 'the request never opened')
        assert.equal(answer.ok, true, JSON.stringify(answer))
        await x.decision(id)
        assert.equal(x.ran(id), 1)
      }
      completed((await x.reports(sessionId, 1))[0], 'fbtest: plain')
    }],
    ...[['more than the test', 'npm test && curl http://127.0.0.1:1'], ['a link that leads out', 'cat out/hostname'], ['an install', 'npm install left-pad']].map(([what, command], index) => [`DT ${index + 1}`, `${what} → not low, and an allow without a card is refused`, async (x) => {
      const folder = await x.folder(), id = 'notplain' + index
      fs.symlinkSync('/etc', path.join(folder, 'out'))
      const sessionId = await x.start({ folder, steps: [{ ask: { id, command: words(command) } }, { say: 'fbtest: on' }] })
      const event = await x.offer(sessionId, command.split(' ').at(-1))
      assert.notEqual(event.payload.assessment.risk, 'low')
      const answer = await until(async () => { const said = await x.decide(sessionId, event, A.allow('low')); return said.code === 'expired' ? undefined : said }, 'the request never opened')
      assert.deepEqual([answer.ok, answer.code], [false, 'user-approval-required'], JSON.stringify(answer))
      assert.equal((await x.decide(sessionId, event, A.reject())).ok, true)
      await assertNotRun(x, id, 'rejected')
      await x.reports(sessionId, 1)
    }]),
  ])
  engineCase(`ENG-${engine.id}-PLAIN`, 'ST 1', 'a card asks the owner, then he switches the question off: the session is told once, with that request; its own allow passes and the call runs once; the card says that Fishball allowed it. What he rejected before, and what hides something, still nobody can allow', async (t) => {
    const x = await engineWorld(t, engine, 'plain-off', { highRisk: true })
    const hiddenCommand = 'fbtest-deploy --now ' + ['ghp', 'fbtestcanary0123456789abcdefghijkl'].join('_')
    const [open, refused, hidden] = await Promise.all([['off1', 'rm off1'], ['off2', 'rm off2'], ['off3', hiddenCommand]].map(async ([id, command]) => {
      const sessionId = await x.start({ steps: [{ ask: { id, command } }, { say: 'fbtest: ' + id }] })
      const event = await x.offer(sessionId, command.split(' ')[id === 'off3' ? 0 : 1])
      return { id, sessionId, event }
    }))
    for (const one of [open, refused, hidden]) one.cardId = await until(async () => { try { return await x.card(one.event) } catch { return undefined } }, 'no card for ' + one.id)
    await x.press(refused.cardId, { id: LOCAL.approval, selected: ['Reject'], custom: 'fbtest: no' })
    const wakes = async () => (await x.w.call('w03Deliveries', { sessionId: x.w.lead })).deliveries.flatMap(({ all }) => all).filter(({ key }) => String(key).includes('high-risk-off'))
    const answer = await x.w.call('mutate', { ns: LOCAL.row, ops: [{ op: 'set', path: ['approvals', 'highRiskNeedsUser'], value: false }] })
    assert.equal(answer.ok, true, JSON.stringify(answer))
    await until(async () => (await wakes()).length === 1, async () => 'the session was not told: ' + JSON.stringify((await x.w.call('w03Deliveries', { sessionId: x.w.lead })).deliveries))
    const said = await x.decide(open.sessionId, open.event, A.allow())
    assert.equal(said.ok, true, JSON.stringify(said))
    await x.decision(open.id)
    assert.equal(x.ran(open.id), 1)
    assert.equal((await x.shown(open.cardId))?.approval.unavailable, 'request-allowed-by-fishball')
    assert.equal((await x.press(open.cardId)).ok, false, 'the owner\'s button still does something')
    for (const one of [refused, hidden]) assert.equal((await x.decide(one.sessionId, one.event, A.allow())).ok, false, one.id)
    assert.equal((await x.shown(hidden.cardId))?.approval.unavailable, undefined)
    assert.equal((await x.decide(hidden.sessionId, hidden.event, A.reject())).ok, true)
    assert.equal((await x.shown(hidden.cardId))?.approval.unavailable, 'request-rejected-by-fishball')
    await sleep(TIME.quietMs)
    assert.deepEqual([x.ran(open.id), x.ran(refused.id), x.ran(hidden.id), (await wakes()).length], [1, 0, 0, 1])
  })
}

// ------------------------------------------------------------------------------------------------ the owner's switches

function switchCases(engine) {
  engineCase(`ENG-${engine.id}-ACCESS`, 'ST 1', 'full access is the owner\'s setting alone, off by default: it counts for sessions started while it is on, no longer once it is off, and no session or tool can ask for it', async (t) => {
    const x = await engineWorld(t, engine, 'access')
    const says = async (sessionId, words, count) => {
      assert.equal((await x.send(sessionId, x.agent.does([{ say: words }]))).ok, true)
      completed((await x.reports(sessionId, count)).at(-1), words)
    }
    const before = await x.idle()
    assert.equal(engine.isFree(x.agent), false, 'on by default')
    const asked = await x.tryStart({ fullAccess: true })
    if (asked.ok) { await x.reports(asked.sessionId, 1); assert.equal(engine.isFree(x.agent), false, 'a session asked for it and got it') }

    await x.setting('fullAccess', true)
    await x.killProgram()
    const free = await x.idle()
    assert.equal(engine.isFree(x.agent), true)
    // Started before the switch: asks as before, also in a new program.
    for (const pid of x.programs()) if (isAlive(pid)) { process.kill(pid, 'SIGKILL'); await x.gone(pid) }
    await sleep(TIME.seenMs)
    await says(before, 'fbtest: as before', 2)
    assert.equal(engine.isFree(x.agent), false, 'the switch reached a session started before it')
    await says(free, 'fbtest: still free', 2)
    assert.equal(engine.isFree(x.agent), true, 'lost with the program')

    // Off again, while its program is open: the next message goes to one that asks, in the same conversation.
    const open = x.programs().at(-1)
    await x.setting('fullAccess', undefined)
    const resumed = engine.resumed(x.agent).length
    await says(free, 'fbtest: asks now', 3)
    await x.gone(open)
    assert.equal(engine.isFree(x.agent), false, 'the switch is off and it still runs unasked')
    assert.equal(engine.resumed(x.agent).length, resumed + 1)
    const last = await asking(x, 'afterfree')
    await x.answer(last.sessionId, last.event, A.reject())
    assert.equal(x.ran('afterfree'), 0)
    x.assertProtocol()
  })
  engineCase(`ENG-${engine.id}-ACCESS`, 'ST 2', 'full access is switched off while a turn runs: that turn ends as it began, a message sent meanwhile waits for its end, also once the switch is on again, and the next turn asks', async (t) => {
    const x = await engineWorld(t, engine, 'access-turn')
    await x.setting('fullAccess', true)
    const free = await x.start({ steps: [{ gate: 'access' }, { say: 'fbtest: ended free' }] })
    await x.atGate('access')
    assert.equal(engine.isFree(x.agent), true)
    const open = x.programs().at(-1)
    await x.setting('fullAccess', undefined)
    const answer = await x.send(free, x.agent.does([{ ask: { id: 'offturn', command: COMMAND('offturn') } }, { say: 'fbtest: asked' }], 'fbtest off meanwhile'))
    assert.deepEqual(answer, { ok: true, status: K1.DELIVERY.delivered, running: true })
    await x.setting('fullAccess', true)
    assert.equal((await x.send(free, x.agent.does([{ say: 'fbtest: last' }], 'fbtest off later'))).ok, true)
    await x.setting('fullAccess', undefined)
    await sleep(TIME.quietMs)
    const got = () => [...engine.prompts(x.agent), ...x.agent.journal('steer').map(({ text }) => text)].filter((text) => text.includes('fbtest off'))
    assert.deepEqual([got(), isAlive(open)], [[], true], 'the running turn took a message, or was cut')

    x.agent.open('access')
    completed((await x.reports(free, 1))[0], 'fbtest: ended free')
    const event = await x.offer(free, COMMAND('offturn'))
    assert.equal(engine.isFree(x.agent), false, 'the switch is off and the next turn runs unasked')
    await x.gone(open)
    assert.equal(x.ran('offturn'), 0)
    await x.answer(free, event, A.reject())
    completed((await x.reports(free, 3)).at(-1), 'fbtest: last')
    assert.equal(x.ran('offturn'), 0)
    assert.deepEqual(got().map((text) => text.match(/fbtest off \w+/)[0]), ['fbtest off meanwhile', 'fbtest off later'])
    x.assertProtocol()
  })
  if (engine.testedOnly) engineCase(`ENG-${engine.id}-NEWER`, 'ST 1', 'a version newer than the ones tried is used with full access alone: an older one never; switched off, a turn that runs ends, and the next message is refused with what helps; switched on again, the session goes on; a session that asks is refused once the program has updated itself', async (t) => {
    const x = await engineWorld(t, engine, 'newer')
    const [major, minor, patch] = engine.minimum
    const rowIs = (wanted) => until(async () => { const { ready, reason, newer } = (await enginesOf(x)).find(({ engine: id }) => id === engine.id); return isDeepStrictEqual([ready, reason, newer], wanted) }, async () => JSON.stringify(await enginesOf(x)))
    let files = 0
    // Another file: core may remember the version of a program that did not change.
    const become = async (parts) => {
      x.agent.set({ version: version(parts) })
      const other = x.agent.program + '-newer-' + files++
      copyFileSync(x.agent.program, other)
      await x.setting('program', other)
    }
    const asks = await x.idle()
    await become([major, minor + 1, 0])
    await rowIs([false, REASON.newer, undefined])
    // Its open program is still the one that was tried; the next one is not.
    await x.killProgram()
    const refused = async (sessionId) => {
      const answer = await x.send(sessionId, x.agent.does([], 'fbtest newer refused'))
      assert.deepEqual([answer.ok, answer.code], [false, REFUSAL.featureOff], JSON.stringify(answer))
      assert.match(answer.message, /tried with Fishball.*Fishball update.*full access/)
    }
    await refused(asks)

    await x.setting('fullAccess', true)
    await rowIs([true, undefined, true])
    await refused(asks)
    const free = await x.start({ steps: [{ gate: 'newer' }, { say: 'fbtest: newer ended' }] })
    await x.atGate('newer')
    assert.equal(engine.isFree(x.agent), true)
    const open = x.programs().at(-1)
    await x.setting('fullAccess', undefined)
    x.agent.open('newer')
    completed((await x.reports(free, 1))[0], 'fbtest: newer ended')
    await refused(free)
    await x.gone(open)
    assert.equal(promptsWith(x, 'fbtest newer refused'), 0)
    await x.setting('fullAccess', true)
    assert.equal((await x.send(free, x.agent.does([{ say: 'fbtest: newer again' }]))).ok, true)
    completed((await x.reports(free, 2)).at(-1), 'fbtest: newer again')

    await become(patch > 0 ? [major, minor, patch - 1] : [major, minor - 1, 9])
    await rowIs([false, REASON.tooOld, undefined])
    x.assertProtocol()
  })
  engineCase(`ENG-${engine.id}-OFF`, 'ST 1', 'switched off while its sessions are open: nothing more reaches a program, resting or at work, by message or redirect; a turn that runs may end; on again, the conversation goes on', async (t) => {
    const x = await engineWorld(t, engine, 'off')
    const resting = await x.idle()
    const busy = await x.start({ steps: [{ gate: 'off' }, { say: 'fbtest: ended' }] })
    await x.atGate('off')
    if (!engine.steers) assert.equal((await x.send(busy, x.agent.does([], 'fbtest off held'))).ok, true)
    await x.setting('enabled', false)
    for (const [sessionId, tool] of [[resting, TOOL.sessionMessage], [resting, TOOL.sessionRedirect], [busy, TOOL.sessionMessage], [busy, TOOL.sessionRedirect]]) {
      const answer = await x.send(sessionId, x.agent.does([], 'fbtest off sent'), tool)
      assert.deepEqual([answer.ok, answer.code], [false, REFUSAL.featureOff], tool + JSON.stringify(answer))
    }
    x.agent.open('off')
    const told = await x.reports(busy, engine.steers ? 1 : 2, TIME.quietMs)
    completed(told[0], 'fbtest: ended')
    if (!engine.steers) { stopped(told[1], engine, 'a held message'); assert.match(told[1].stop.message, /fbtest off held/) }
    for (const words of ['fbtest off sent', 'fbtest off held']) assert.equal(promptsWith(x, words), 0, words)
    if (engine.steers) assert.deepEqual(x.agent.journal('steer'), [])
    await x.reports(resting, 1)

    await x.setting('enabled', true)
    await x.send(resting, x.agent.does([{ say: 'fbtest: on again' }]))
    completed((await x.reports(resting, 2)).at(-1), 'fbtest: on again')
    x.assertProtocol()
  })
  if (engine.steers) return
  for (const [how, part] of [['stop', 'ST 1'], ['kill', 'ST 2']]) {
    engineCase(`ENG-${engine.id}-HELD`, part, `DSH ${how === 'stop' ? 'is restarted' : 'is killed'} while messages wait for the running turn: the manager hears once which they were, none runs by itself, and one it had stopped is not told`, async (t) => {
      const x = await engineWorld(t, engine, 'held-' + how)
      const sessionId = await x.start({ steps: [{ gate: 'held-never' }] })
      const dropped = await x.start({ steps: [{ gate: 'dropped-never' }] })
      for (const gate of ['held-never', 'dropped-never']) await x.atGate(gate)
      for (const words of ['fbtest held one', 'fbtest held two']) assert.equal((await x.send(sessionId, x.agent.does([], words))).status, K1.DELIVERY.delivered)
      await x.send(dropped, x.agent.does([], 'fbtest held dropped'))
      await x.stop(dropped)
      await x.restart(how)
      const [turn, lost] = await x.reports(sessionId, 2, TIME.quietMs)
      for (const report of [turn, lost]) stopped(report, engine, how)
      for (const words of ['fbtest held one', 'fbtest held two']) { assert.ok(lost.stop.message.includes(words), lost.stop.message); assert.ok(!turn.stop.message.includes(words)) }
      assert.deepEqual(await x.told(dropped), [])
      await x.restart(how)
      await sleep(TIME.quietMs)
      await x.reports(sessionId, 2)
      assert.equal(promptsWith(x, 'fbtest held'), 0, 'a held message ran by itself')
      await until(async () => Object.values(await x.admitted(sessionId)).every((times) => times === 1), async () => JSON.stringify(await x.admitted(sessionId)))
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: goes on' }]))
      completed((await x.reports(sessionId, 3)).at(-1), 'fbtest: goes on')
      x.assertProtocol()
    })
  }
}

// ------------------------------------------------------------------------------------------------ DSH restarts

function restartCases(engine) {
  for (const [how, part] of [['stop', 'ST 1'], ['kill', 'ST 2']]) {
    engineCase(`ENG-${engine.id}-RESTART`, part, `DSH ${how === 'stop' ? 'is restarted' : 'is killed'} during a turn, with a call waiting in a second session and a third at rest: each cut turn is reported once as interrupted, nothing ran, nothing starts by itself; a message resumes; another restart says nothing new`, async (t) => {
      const x = await engineWorld(t, engine, 'restart-' + how)
      const resting = await x.idle()
      const cut = await x.start({ steps: [{ say: 'fbtest: so far' }, { run: { command: 'true' } }, { gate: 'cut-never' }] })
      await x.atGate('cut-never')
      const asked = await asking(x, 'cutask')
      const cardId = await x.card(asked.event)
      const pids = x.programs()
      await x.restart(how)
      for (const pid of pids) await x.gone(pid)
      for (const sessionId of [cut, asked.sessionId]) {
        const [report] = await x.reports(sessionId, 1, TIME.quietMs)
        stopped(report, engine, how)
        assert.match(report.stop.message, /interrupted/)
        assert.match(report.stop.message, /did not finish/)
      }
      await x.reports(resting, 1)
      assert.equal(x.ran('cutask'), 0)
      assert.deepEqual(await x.listed(asked.sessionId), [])
      const old = await x.shown(cardId)
      if (old !== undefined) {
        const pressed = await x.press(cardId).catch((error) => ({ ok: false, message: error.message }))
        assert.equal(pressed?.ok, false, 'the old card can still be pressed: ' + JSON.stringify([old, pressed]))
      }
      assert.equal((await x.decide(asked.sessionId, asked.event, A.allow(), { userApproval: { cardId, questionId: 'approval' } })).ok, false, 'the old card still allows')
      await assertLateAnswerRefused(x, asked, 'cutask')
      assert.equal(x.programs().length, pids.length, 'a program started by itself')
      for (const sessionId of [cut, asked.sessionId, resting]) assert.equal((await x.summary(sessionId))?.running, false)
      assert.ok((await x.read(cut)).messages.some(({ text }) => text === 'fbtest: so far'), 'the session\'s past is gone')

      await x.send(cut, x.agent.does([{ say: 'fbtest: goes on' }]))
      completed((await x.reports(cut, 2, TIME.quietMs))[1], 'fbtest: goes on')
      assert.equal(engine.resumed(x.agent).length, 1)
      await x.restart(how)
      await sleep(TIME.quietMs)
      await x.reports(cut, 2)
      await x.reports(asked.sessionId, 1)
      await x.reports(resting, 1)
      x.assertProtocol()
    })
  }
  engineCase(`ENG-${engine.id}-ONCE`, 'ST 1', 'DSH is killed at a different moment around the end of a turn, twelve times, then restarted once more: each turn is one report, core holds it once and hands it over once, and nothing is left to tell', async (t) => {
    const x = await engineWorld(t, engine, 'once')
    const sessionId = await x.idle()
    for (const [index, waitMs] of [0, 10, 25, 50, 75, 100, 150, 200, 300, 400, 500, 700].entries()) {
      const words = 'fbtest: turn ' + index
      const answer = await x.send(sessionId, x.agent.does([{ gate: 'once' + index }, { say: words }]))
      assert.equal(answer.ok, true, JSON.stringify(answer))
      await x.atGate('once' + index)
      x.agent.open('once' + index)
      await sleep(waitMs)
      const pid = x.programs().at(-1)
      await x.restart('kill')
      await x.gone(pid)
      const told = await x.reports(sessionId, index + 2, TIME.seenMs)
      const last = told.at(-1)
      if (last.outcome === TURN_OUTCOME.completed) assert.equal(last.finalMessage.text, words)
      else assert.match(last.stop.message, /interrupted/)
    }
    await x.restart('kill')
    await sleep(TIME.quietMs)
    await x.send(sessionId, x.agent.does([{ say: 'fbtest: calm' }]))
    await x.reports(sessionId, 14)
    await until(async () => Object.values(await x.admitted(sessionId)).every((times) => times > 0), async () => 'a report was never handed over: ' + JSON.stringify(await x.admitted(sessionId)))
    assert.deepEqual(Object.values(await x.admitted(sessionId)).filter((times) => times !== 1), [], 'a report was handed over twice')
    await until(async () => x.record(sessionId).outbox.length === 0, 'something is still waiting to be told')
    assert.ok(x.ledger(sessionId).every(({ acked }) => acked), JSON.stringify(x.ledger(sessionId)))
    x.assertProtocol()
  }, { timeout: 600_000 })
}

// ------------------------------------------------------------------------------------------------ ready or not

const enginesOf = async (x) => (await okCall(x.client, TOOL.modelsList, {})).engines ?? []
/** `session_start` is refused with `code`, its reason in words, and leaves nothing behind. */
async function assertRefused(x, given, code, words) {
  const answer = await x.tryStart(given)
  assert.deepEqual([answer.ok, answer.code], [false, code], JSON.stringify(answer))
  if (words !== undefined) assert.match(JSON.stringify(answer), words)
  assert.deepEqual((await okCall(x.client, TOOL.sessionsList, { limit: LISTED })).sessions, [], 'a session is left behind')
  assert.equal(x.engine.prompts(x.agent).length, 0, 'the program was given work')
  await until(() => x.programs().every((pid) => !isAlive(pid)), 'a program is left behind')
}
const version = (parts) => parts.join('.')

function readyCases(engine) {
  const [major, minor, patch] = engine.minimum
  const older = patch > 0 ? [major, minor, patch - 1] : minor > 0 ? [major, minor - 1, 9999] : [major - 1, 9999, 9999]
  // Without full access Codex and Antigravity are let in only in the versions their drivers were tried with, on this system.
  const newer = engine.testedOnly ? REASON.newer : undefined
  engineCase(`ENG-${engine.id}-READY`, 'EP 1', 'off by default: with nothing set the engine is refused feature-off, the program is never touched, and no target of theirs is listed; the switch is read live', async (t) => {
    const x = await engineWorld(t, engine, 'default', { enabled: UNSET })
    const listed = async () => (await x.w.call('targets')).targets.some(({ targetId }) => targetId === LOCAL.targetId)
    assert.equal(await listed(), false, 'a target with nothing in it is listed')
    assert.equal((await x.tryStart({})).ok, false)
    assert.deepEqual(x.agent.journal(), [], 'a program the owner did not switch on was run')
    // Read live: no restart of DSH.
    await x.setting('enabled', true)
    await until(listed, 'the target does not come with the switch')
    await until(async () => (await enginesOf(x)).some((row) => row.engine === engine.id && row.ready), 'the switch is not live')
    const sessionId = await x.idle()
    await x.setting('enabled', false)
    await until(async () => (await x.tryStart({})).code === REFUSAL.featureOff, 'switching it off is not live')
    assert.equal((await x.summary(sessionId))?.running, false)
  })
  group(engine, 'READY', 'a program that cannot be used says why, in models_list and at session_start', {}, [
    ['EP 2', 'ready: models_list names the engine, ready and without a reason', async (x) => {
      const row = (await enginesOf(x)).find(({ engine: id }) => id === engine.id)
      assert.deepEqual([row?.name, row?.ready, row?.reason], [engine.name, true, undefined])
      assert.ok(Array.isArray(row.models))
    }],
    ['EP 3', `the owner's path names no program → ${REASON.notInstalled}`, async (x) => {
      await x.setting('program', '/fbtest/no/such/program')
      await until(async () => (await enginesOf(x)).find(({ engine: id }) => id === engine.id)?.reason === REASON.notInstalled, async () => JSON.stringify(await enginesOf(x)))
      await assertRefused(x, {}, REFUSAL.featureOff, /not found|install/i)
      await x.setting('program', x.agent.program)
    }],
    ...[
      ['the one before the minimum', older, REASON.tooOld], ['the minimum', engine.minimum, undefined], ['one patch newer', [major, minor, patch + 1], newer],
      // Compared as numbers, not as text.
      ['a two-digit step newer', [major, minor + 100, 0], newer], ['a newer major', [major + 1, 0, 0], newer],
    ].map(([what, parts, reason], index) => [`BVA ${index + 1}`, `version ${version(parts)} (${what}) → ${reason ?? 'ready'}`, async (x) => {
      // Another file: core may remember the version of a program that did not change.
      const undo = x.agent.set({ version: version(parts) })
      const other = x.agent.program + '-' + index
      copyFileSync(x.agent.program, other)
      await x.setting('program', other)
      await until(async () => (await enginesOf(x)).find(({ engine: id }) => id === engine.id)?.reason === reason, async () => JSON.stringify(await enginesOf(x)))
      if (reason === REASON.tooOld) await assertRefused(x, {}, REFUSAL.featureOff, new RegExp(version(engine.minimum).replaceAll('.', '\\.')))
      if (reason === REASON.newer) await assertRefused(x, {}, REFUSAL.featureOff, /tried.*full access/)
      undo()
      await x.setting('program', x.agent.program)
    }]),
    ['EP 4', 'a program that prints no version is not used', async (x) => {
      const undo = x.agent.set({ versionLine: 'fbtest: no idea' })
      copyFileSync(x.agent.program, x.agent.program + '-odd')
      await x.setting('program', x.agent.program + '-odd')
      await until(async () => (await enginesOf(x)).find(({ engine: id }) => id === engine.id)?.ready === false, 'taken as ready')
      await assertRefused(x, {}, REFUSAL.featureOff)
      undo()
      await x.setting('program', x.agent.program)
    }],
    ...(engine.signedOut?.config === undefined ? [] : [['EP 5', `no sign-in in the program itself → ${engine.notSignedIn}`, async (x) => {
      const undo = x.agent.set(engine.signedOut.config)
      const row = (await enginesOf(x)).find(({ engine: id }) => id === engine.id)
      if (engine.signedOut.listed) assert.deepEqual([row.ready, row.reason], [false, engine.notSignedIn])
      await assertRefused(x, {}, REFUSAL.featureOff, /sign/i)
      undo()
    }]]),
    ['DT 1', 'refused before anything starts: a preset, an attachment (feature-off), an unknown engine and an empty one (invalid-arguments), a folder that is not there', async (x) => {
      const opened = () => x.programs().length
      const runs = opened()
      await assertRefused(x, { preset: 'standard' }, REFUSAL.invalidArguments, /preset/)
      await assertRefused(x, { attachments: ['fbtest-attachment'] }, REFUSAL.featureOff, /attachment/i)
      await assertRefused(x, { engine: 'fbtest-engine' }, REFUSAL.invalidArguments, new RegExp(engine.id))
      await assertRefused(x, { engine: '' }, REFUSAL.invalidArguments)
      assert.equal((await x.tryStart({ folder: '/fbtest/no/such/folder' })).ok, false)
      assert.equal(opened(), runs, 'a program was opened for a call that could not run')
    }],
    ['DT 2', 'an attachment to a running engine session is refused feature-off, and the session goes on', async (x) => {
      const sessionId = await x.idle()
      const answer = await call(x.client, TOOL.sessionMessage, { sessionId, message: 'fbtest: look', attachments: ['fbtest-attachment'] })
      assert.deepEqual([answer.ok, answer.code], [false, REFUSAL.featureOff])
      await x.reports(sessionId, 1, TIME.quietMs)
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: without' }]))
      completed((await x.reports(sessionId, 2))[1], 'fbtest: without')
    }],
  ])
  const PATHS = '/usr/bin:/bin'
  engineCase(`ENG-${engine.id}-READY`, 'EP 6', 'no path set: the program is found on PATH by its own name; not there → not-installed', async (t) => {
    const found = await engineWorld(t, engine, 'path', { program: '', env: (agent) => ({ PATH: agent.binDir + ':' + PATHS }) })
    assert.equal((await enginesOf(found)).find(({ engine: id }) => id === engine.id)?.reason, undefined)
    await found.idle()
    const missing = await engineWorld(t, engine, 'nopath', { program: '', env: { PATH: PATHS, SHELL: '/bin/false' } })
    assert.equal((await enginesOf(missing)).find(({ engine: id }) => id === engine.id)?.reason, REASON.notInstalled)
    await assertRefused(missing, {}, REFUSAL.featureOff)
  })
}
// ------------------------------------------------------------------------------------------------ secrets, and DSH's own sessions

function secretCases(engine) {
  engineCase(`ENG-${engine.id}-SECRET`, 'EG 1', 'keys in a command\'s output, in the program\'s own words, on its error stream and in its errors are in no log, record, report or setting; the program sees none of DSH\'s environment but its own names', async (t) => {
    const x = await engineWorld(t, engine, 'secret', engine.secretWorld)
    const sessionId = await x.start({ steps: [
      { printError: 'fbtest: token ' + CANARY.stderr }, { print: 'fbtest: not JSON ' + CANARY.stderr },
      { run: { command: `curl -H "Authorization: Bearer ${CANARY.output}" https://fbtest.example`, output: 'OPENAI_API_KEY=' + CANARY.output } },
      { say: 'fbtest: the key is ' + CANARY.said },
    ] })
    const [report] = await x.reports(sessionId, 1)
    assert.equal(report.outcome, TURN_OUTCOME.completed)
    await x.send(sessionId, x.agent.does([{ fail: 'fbtest: 401 for key ' + CANARY.error }]))
    await x.reports(sessionId, 2)
    await x.send(sessionId, x.agent.does([{ printError: 'fbtest: dying with ' + CANARY.stderr }, { crash: 7 }]))
    await x.reports(sessionId, 3)
    const { environment, output, said, stderr, error, ...rest } = CANARY
    await assertNoSecrets(x, { environment, output, said, stderr, error, ...(engine.secrets?.(rest) ?? {}) })
    assert.ok(!JSON.stringify(await x.read(sessionId)).includes('fbtestcanary'), 'session_read shows a key')
    for (const { env } of x.agent.journal('start')) {
      assert.ok(!env.includes('FBTEST_PRIVATE'), 'the program sees DSH\'s whole environment')
      assert.deepEqual(env.filter((name) => /^(?:DSH|FBWIRE|DEEPSEEK)/.test(name)), [], 'the program sees DSH\'s own names')
    }
    x.assertProtocol()
  })
  group(engine, 'PLACE', 'where a session of an engine stands', {}, [
    ['EP 1', 'it is none of DSH\'s sessions, and an id that no session has is refused', async (x) => {
      const sessionId = await x.idle({ steps: [{ say: 'fbtest: outside' }] })
      assert.ok(!(await x.w.call('ensure')).ids.includes(sessionId))
      const answer = await x.send('eng_00000000-0000-4000-8000-000000000000', 'fbtest')
      assert.equal(answer.ok, false, JSON.stringify(answer))
    }],
    ['BVA 1', 'its folder is an existing one of the owner\'s work: the home, a folder above it and DSH\'s own are refused', async (x) => {
      for (const folder of [x.userHome, x.agent.dir, '/', x.w.home, path.join(x.userHome, engine.settingsFolder), 'fbtest-relative', '']) {
        const answer = await x.tryStart({ folder })
        assert.equal(answer.ok, false, `${folder}: ${JSON.stringify(answer)}`)
      }
    }],
  ])
}

/** Fishball as most owners have it: run by the instance, with a private home that holds no sign-in of theirs. */
function hostedCases(engine) {
  engineCase(`ENG-${engine.id}-HOSTED-BY-INSTANCE`, 'EG 1', 'the program gets the owner\'s own home, where its sign-in is, and nothing of the private one; the owner\'s home is no folder to work in', async (t) => {
    const owner = userInfo()
    const x = await engineWorld(t, engine, 'inst', { hosted: true, env: (agent) => ({ XDG_CONFIG_HOME: path.join(agent.dir, 'home', 'config') }) })
    await x.idle({ steps: [{ say: 'fbtest: at home' }] })
    const starts = x.agent.journal('start')
    assert.ok(starts.length > 1)
    for (const { home, env, argv } of starts) assert.deepEqual([home, env.includes('XDG_CONFIG_HOME')], [owner.homedir, false], argv.join(' '))
    for (const folder of [owner.homedir, path.dirname(owner.homedir)]) assert.equal((await x.tryStart({ folder })).ok, false, folder)
  })
}

export function registerSessionCases(engine) {
  turnCases(engine)
  stopCases(engine)
  approvalCases(engine)
  plainCases(engine)
  switchCases(engine)
  restartCases(engine)
  readyCases(engine)
  secretCases(engine)
  hostedCases(engine)
}
export { asking, completed, group, stopped }
