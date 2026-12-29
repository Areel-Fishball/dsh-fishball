import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { importBound } from 'fishball-test-helpers/bind'

const load = file => importBound(resolve(import.meta.dirname, '../src', file))
const { TASK_ADMISSION } = await load('task-admission.js')
const { installTaskDeliveryGate, TASK_DELIVERY_GATE: gate } = await load('task-delivery-gate.js')

const { reason } = TASK_ADMISSION
const sessionId = 'task-session'
const admitted = { ok: true, reason: reason.admitted, taskId: 'T-1', sessionId, generation: TASK_ADMISSION.firstGeneration }
const attempts = 16
const input = [{ id: 'fresh', source: { kind: 'plugin' } }, gate.inboxTarget.turn, true]

function startup(send) {
  const hooks = new Map()
  const warnings = []
  const deliveries = []
  const state = { verdict: { ok: false, reason: reason.unbound, sessionId } }
  const agent = { id: sessionId, send: send ?? ((...args) => deliveries.push(args)) }
  installTaskDeliveryGate({ on: (event, handler) => hooks.set(event, handler) }, {
    admission: { isTaskSession: id => id === sessionId, admitSession: () => state.verdict },
    logger: { warn: (...args) => warnings.push(args) },
  })
  hooks.get(gate.events.created)({ agent, source: gate.source.startup })
  return { state, agent, deliveries, warnings, hooks }
}

function refuseBurst({ agent, warnings, deliveries }) {
  const before = deliveries.length
  for (let i = 0; i < attempts; i++) {
    const message = { ...input[0], id: String(i) }
    assert.doesNotThrow(() => agent.send(message, gate.inboxTarget.step, true))
  }
  assert.equal(deliveries.length, before)
  assert.equal(warnings.length, 1, 'repeated refusals must not flood the log')
}

test('never-bound task drops repeated external input without throwing or replaying it after binding', () => {
  const world = startup()
  refuseBurst(world)
  world.state.verdict = admitted
  world.agent.send(...input)
  assert.deepEqual(world.deliveries, [input])
})

for (const refusal of [reason.bindingChanged, reason.generationChanged, reason.closing, reason.closed, reason.archived]) {
  test(`live task stops delivering external input without throwing: ${refusal}`, () => {
    const world = startup()
    world.state.verdict = admitted
    world.agent.send(...input)
    assert.deepEqual(world.deliveries, [input])
    world.state.verdict = { ...admitted, ok: false, reason: refusal }
    refuseBurst(world)
  })
}

test('admitted send propagates the original delivery error', () => {
  const failure = new Error('delivery failed')
  const { agent, state } = startup(() => { throw failure })
  state.verdict = admitted
  assert.throws(() => agent.send(...input), error => error === failure)
})

test('closed task still refuses raw resume and schedule resolution with typed errors', async () => {
  const { hooks, state, agent } = startup()
  state.verdict = { ...admitted, ok: false, reason: reason.closed }
  const expected = { code: TASK_ADMISSION.errorCode, reason: reason.closed }
  assert.throws(() => hooks.get(gate.events.created)({ agent, source: 'resume' }), expected)
  await assert.rejects(hooks.get(gate.events.scheduleResolve)(sessionId, assert.fail), expected)
})

const user = { kind: 'user' }
test('non-waking user injection is dropped without throwing', () => {
  const { agent, deliveries } = startup()
  assert.doesNotThrow(() => agent.send({ ...input[0], source: user }, gate.inboxTarget.step, false))
  assert.deepEqual(deliveries, [])
})

for (const source of [
  user, { kind: 'schedule' }, { kind: 'fishball-task-brief', taskId: admitted.taskId }, { kind: 'fishball-wake' },
]) {
  test(`refused ${source.kind} throws a typed admission error without delivering`, () => {
    const { agent, deliveries } = startup()
    const expected = { code: TASK_ADMISSION.errorCode, reason: reason.unbound }
    assert.throws(() => agent.send({ ...input[0], source }, gate.inboxTarget.turn, true), expected)
    assert.deepEqual(deliveries, [])
  })
}

for (const [kind, target] of [
  ['agent-message', gate.inboxTarget.step],
  ['goal', gate.inboxTarget.turn],
  ['session-auto-resume', gate.inboxTarget.turn],
]) {
  const args = [{ ...input[0], source: { kind } }, target, true]
  for (const refusal of [reason.unbound, reason.closing, reason.closed]) {
    test(`${kind} throws a typed refusal without delivery when ${refusal}`, () => {
      const { agent, state, deliveries } = startup()
      if (refusal !== reason.unbound) state.verdict = { ...admitted, ok: false, reason: refusal }
      assert.throws(() => agent.send(...args), { code: TASK_ADMISSION.errorCode, reason: refusal })
      assert.deepEqual(deliveries, [])
    })
  }
  test(`${kind} delivers exactly once when bound`, () => {
    const { agent, state, deliveries } = startup()
    state.verdict = admitted
    agent.send(...args)
    assert.deepEqual(deliveries, [args])
  })
}
