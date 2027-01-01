/** A main session on a coding agent (fishball-shared/agent-provider) is not kept warm: each beat would be a whole turn of the agent. */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'

for (const { provider, beats } of [{ provider: 'deepseek', beats: 1 }, { provider: 'fishball-agents', beats: 0 }]) {
  test(`HB-AGENT EP ${provider}: ${beats} beat after a turn`, async () => {
    const { startHeartbeat } = await importBound(path.join(import.meta.dirname, '..', 'src', 'heartbeat.js'))
    const sent = []
    const handlers = new Map()
    const stops = []
    const session = { id: 's', snapshotEvents: () => [] }
    startHeartbeat({
      agentCtx: { on: (name, fn) => handlers.set(name, fn), effect: (fn) => stops.push(fn()), get: () => undefined },
      agent: { session, model: { current: () => ({ provider, model: 'm' }) } },
      config: { intervalSeconds: 0.05, maxConsecutive: 1, compactThresholdTokens: 1 },
      enqueueWake: async (tick) => { sent.push(tick) }, logger: { warn() {}, info() {} }, now: Date.now,
    })
    let seq = 0
    const say = (type, data = {}) => handlers.get('session/event')(session, { type, seq: ++seq, time: Date.now(), data })
    say('turn/start'); say('user/message', { source: { kind: 'user' }, content: [] }); say('step/start'); say('turn/end', { reason: { kind: 'completed' } })
    await new Promise((resolve) => setTimeout(resolve, 200))
    for (const stop of stops) stop()
    assert.equal(sent.length, beats)
  })
}
