/**
 * The presets that go with a work session, the bridge half (DESIGN §51.4): what the façade sends at a start and with a later message, with a
 * fake link, a fake task port and a fake `presets` port. What the texts hold is presets-start.test.mjs. A plugin's message that names a task is
 * that task's (DESIGN §53.1), so the same goes with it.
 * Techniques: EP (each call path, values of `work_preset`), DT (the port's answer × what is sent and attached; the preset's choices × the call's own).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { importBound } from 'fishball-test-helpers/bind'
import { MCP, TASK_START } from '../contracts/constants.js'
import { TASK } from '../src/bridge/constants.js'
import { START_PRESET } from '../src/presets/constants.js'
import { SUBJECT } from './bridge/constants.mjs'
import { FakeLink } from './bridge/fakes.mjs'

const START = TASK_START.tools.sessionStart
const SEND = MCP.tools.sessionMessage
const REDIRECT = MCP.tools.sessionRedirect
const SESSION = 'fbtest-session-1'
const WORKER = { targetId: 'fbtest-target-1', endpointEpoch: 'fbtest-epoch-1', sessionId: SESSION }
const ADDED = '\n\nThe presets.'
const ARGS = Object.freeze({ folder: 'fbtest-ws', title: 'T', message: 'Do it.' })
/** What a start for task `t1` sends without presets: its worktree, and the note on it, which the presets go below (DESIGN §47). */
const SENT = Object.freeze({ ...ARGS, worktree: 't1', message: ARGS.message + '\n\n' + TASK.text.worktreeNote })
const { [SUBJECT.factory]: createBridge } = await importBound(SUBJECT.entry)
/** What the port keeps for a session is the port's own: the bridge only hands it on. */
const KEPT = Object.freeze({ fbtest: 'kept', parts: Object.freeze(['The presets.']) })
const gives = (choices = {}) => ({ start: () => ({ ok: true, text: ADDED, kept: KEPT, choices }) })

/** One façade; `given`: the presets port's answers by method, undefined for a policy without one; `answers`: what the target answers in turn, else an accepted call. */
function world(given, answers = []) {
  const seen = { sent: [], asked: [], attached: [], started: [] }
  const answer = (name) => (args) => { seen.sent.push({ name, args: structuredClone(args) }); return answers.shift() ?? { ok: true, sessionId: SESSION } }
  const names = [START, SEND, REDIRECT]
  const link = new FakeLink({
    tools: names.map((name) => ({ name, inputSchema: { type: 'object', properties: { message: { type: 'string' }, worktree: { type: 'string' } }, additionalProperties: true } })),
    answers: Object.fromEntries(names.map((name) => [name, answer(name)])),
  })
  const port = {
    check: async () => ({ ok: true }), attach: async (args) => { seen.attached.push(args); return { ok: true, bindingId: 'b1' } },
    workSession: async () => ({ ok: true, bindingId: 'b1' }),
  }
  const presets = given === undefined ? undefined : {
    start: async (args) => { seen.asked.push(args); return given.start(args) },
    started: async (...args) => { seen.started.push(args) },
    again: async (...args) => { seen.asked.push(args); return given.again(...args) },
  }
  const facade = createBridge({ link, target: { targetId: WORKER.targetId, endpointEpoch: WORKER.endpointEpoch }, taskStart: { port: () => port, ...(presets === undefined ? {} : { presets }) } })
  const offered = []
  facade.mountWork({ register(definition) { offered.push(definition); return () => {} } })
  const tool = (name) => offered.find((definition) => definition.name === facade.offeredName(name))
  const client = facade.bridge('fbtest-plugin', names)
  return { seen, tool, client, paths: { 'scoped client': (args) => client.call(START, args), 'model tool': (args) => tool(START).execute(args, {}) }, say: { 'scoped client': (name, args) => client.call(name, { taskId: 't1', sessionId: SESSION, ...args }), 'model tool': (name, args) => tool(name).execute({ taskId: 't1', sessionId: SESSION, ...args }, {}) } }
}

for (const path of ['scoped client', 'model tool']) {
  caseTest('BRIDGE-PRESET-EP', path, 'a start sends its message with the presets below it, none of core\'s arguments, and what was sent is kept for the session', async () => {
    const { seen, paths } = world(gives())
    assert.equal((await paths[path]({ ...ARGS, taskId: 't1', stepId: 's1', work_preset: 'ui-copy' })).ok, true)
    assert.deepEqual(seen.asked, [{ taskId: 't1', message: SENT.message, name: 'ui-copy' }])
    assert.deepEqual(seen.sent, [{ name: START, args: { ...SENT, message: SENT.message + ADDED } }])
    assert.deepEqual(seen.attached.map(({ taskId, sessionId }) => [taskId, sessionId]), [['t1', SESSION]])
    assert.deepEqual(seen.started, [[WORKER, KEPT]])
  })
}

const REFUSAL = { ok: false, code: 'invalid-arguments', field: 'work_preset', message: 'too long' }
for (const [row, start, expected] of [
  ['refuses', () => REFUSAL, REFUSAL],
  ['throws', () => { throw new Error('fbtest') }, { ok: false, code: 'operation-failed' }],
]) {
  caseTest('BRIDGE-PRESET-DT', row, `a port that ${row} ends the start: nothing is sent and nothing attached`, async () => {
    const { seen, paths } = world({ start })
    const result = await paths['model tool']({ ...ARGS, taskId: 't1' })
    for (const [key, value] of Object.entries(expected)) assert.equal(result[key], value, key)
    assert.deepEqual([seen.sent, seen.attached], [[], []])
  })
}

for (const name of [['ui-copy'], 1, {}, null]) {
  caseTest('BRIDGE-PRESET-EP', JSON.stringify(name), 'a work_preset that is no name refuses the start before anything is asked or sent', async () => {
    const { seen, paths } = world(gives())
    const result = await paths['scoped client']({ ...ARGS, taskId: 't1', work_preset: name })
    assert.deepEqual([result.ok, result.code, result.field], [false, 'invalid-arguments', 'work_preset'])
    assert.deepEqual([seen.asked, seen.sent, seen.attached], [[], [], []])
  })
}

const nothing = (more) => ({ start: () => ({ ok: true, text: '', choices: {}, ...more }) })
for (const [row, given, started] of [
  ['no port', undefined, []], ['an empty text and nothing to keep', nothing(), []], ['an empty text, kept undefined', nothing({ kept: undefined }), []],
  ['an empty text with something to keep', nothing({ kept: KEPT }), [[WORKER, KEPT]]], ['an empty text, kept empty too', nothing({ kept: '' }), [[WORKER, '']]],
]) {
  caseTest('BRIDGE-PRESET-DT', row, 'the message goes as it is, and what the port gave to keep, if anything, is handed on unchanged', async () => {
    const { seen, paths } = world(given)
    assert.equal((await paths['model tool']({ ...ARGS, taskId: 't1' })).ok, true)
    assert.deepEqual([seen.sent, seen.started], [[{ name: START, args: { ...SENT } }], started])
  })
}

const CHOICES = Object.freeze({ model: 'p/m', reasoningEffort: 'high', agent: 'claude' })
for (const [row, own, sent] of [
  ['nothing', {}, CHOICES], ['a model', { model: 'p/other' }, { model: 'p/other' }], ['an effort', { reasoningEffort: 'low' }, { ...CHOICES, reasoningEffort: 'low' }],
  ['an agent', { agent: 'codex' }, { agent: 'codex' }], ['a DSH preset', { preset: 'plan' }, { preset: 'plan' }],
]) {
  caseTest('BRIDGE-CHOICE-DT', `the call gives ${row}`, 'its own agent, DSH preset or model leaves out all of the preset\'s choices, its own effort only that one', async () => {
    const { seen, paths } = world(gives(CHOICES))
    assert.equal((await paths['model tool']({ ...ARGS, ...own, taskId: 't1' })).ok, true)
    assert.deepEqual(seen.sent, [{ name: START, args: { ...SENT, message: SENT.message + ADDED, ...sent } }])
  })
}

for (const [code, calls] of [['invalid-arguments', 2], ['invalid-decision', 2], ['feature-off', 2], ['operation-failed', 1]]) {
  caseTest('BRIDGE-CHOICE-DT', code, calls === 2 ? 'the start goes once more without the preset\'s choices, and the answer says so' : 'the start is not tried again', async () => {
    const { seen, paths } = world(gives(CHOICES), [{ ok: false, code }])
    const result = await paths['model tool']({ ...ARGS, taskId: 't1' })
    assert.equal(seen.sent.length, calls)
    if (calls === 1) return assert.equal(result.code, code)
    assert.deepEqual(seen.sent[1].args, { ...SENT, message: SENT.message + ADDED })
    assert.deepEqual([result.ok, result.presetNotice], [true, START_PRESET.notice.text])
  })
}

test('BRIDGE-CHOICE-DT a refusal without any choice of the preset is the answer, and so is the second one', async () => {
  const refusal = { ok: false, code: 'invalid-arguments', message: 'folder' }
  for (const [choices, calls] of [[{}, 1], [CHOICES, 2]]) {
    const { seen, paths } = world(gives(choices), [refusal, refusal])
    const result = await paths['model tool']({ ...ARGS, taskId: 't1' })
    assert.deepEqual([result.code, result.presetNotice, seen.sent.length, seen.attached], [refusal.code, undefined, calls, []])
  }
})

for (const path of ['scoped client', 'model tool']) for (const name of [SEND, REDIRECT]) {
  caseTest('BRIDGE-AGAIN-DT', path + ', ' + name, 'a later message for a task carries what is due, which counts as sent only when the target took it', async () => {
    let sent = 0
    const given = { again: () => ({ ok: true, text: ADDED, sent: () => { sent += 1 } }) }
    const { seen, say } = world(given, [{ ok: false, code: 'operation-failed' }])
    assert.equal((await say[path](name, { message: 'Go on.' })).ok, false)
    assert.equal(sent, 0)
    assert.equal((await say[path](name, { message: 'Go on.', stepId: 's1' })).ok, true)
    assert.equal(sent, 1)
    assert.deepEqual(seen.asked, [[WORKER, 'Go on.'], [WORKER, 'Go on.']])
    assert.deepEqual(seen.sent[1], { name, args: { sessionId: SESSION, message: 'Go on.' + ADDED } })
  })
}

test('BRIDGE-AGAIN-EP only the start offers `work_preset`, and not as required; a message of no task carries no presets', async () => {
  const { seen, tool, client } = world(gives())
  const { properties, required } = tool(START).parameters
  assert.equal(properties.work_preset.type, 'string')
  assert.equal(required.includes('work_preset'), false)
  assert.equal(Object.hasOwn(tool(SEND).parameters.properties, 'work_preset'), false)
  for (const name of [SEND, REDIRECT]) await client.call(name, { sessionId: SESSION, message: 'Go on.' })
  assert.deepEqual(seen.asked, [])
  assert.deepEqual(seen.sent, [SEND, REDIRECT].map((name) => ({ name, args: { sessionId: SESSION, message: 'Go on.' } })))
})
