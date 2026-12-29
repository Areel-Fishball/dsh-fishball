import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { bootCore } from './support/core-world.mjs'
import { L00 } from './l00/names.mjs'

const taskId = 't_l00_early'
const early = 'external-before-brief'
const D = L00.dsh

test('task creation survives an early plugin message; only the brief runs and closure still refuses input', { timeout: L00.budget.testMs }, async t => {
  const h = await bootCore(undefined, {
    extension: path.join(import.meta.dirname, 'early-message-world.mjs'),
    overlay: [L00.boardOff],
  })
  t.after(() => h.stop())
  await h.call('ensure')
  await h.call('armEarly', { marker: early })
  const { tasks } = await h.call('setup', { taskIds: [taskId] })
  const sessionId = tasks[taskId]
  assert.deepEqual(await h.call('sentEarly'), [sessionId])
  const observe = async () => (await h.call('l00Observe', { sessionIds: [sessionId] }))[0]
  const timeline = () => h.call('l00Timeline', { sessionId })
  const before = await timeline()
  assert.deepEqual(before.filter(e => e.type === D.userMessage && e.source?.kind !== 'runtime-context').map(e => e.text), [L00.brief(taskId)[0].text])
  assert.deepEqual(before.filter(e => e.type === D.turnEnd).map(e => e.id), [D.completed.kind])
  const live = await observe()
  assert.equal(live.status, D.idle)
  assert.ok(live.requests > 0)
  assert.equal(JSON.stringify(await h.call('requests', { sessionId, from: 0 })).includes(early), false)
  assert.deepEqual([live.nextStep, live.nextTurn], [[], []])

  await h.call('l00SetStanding', { taskId, open: false, closing: false })
  assert.ok((await h.call('l00Archive', { sessionId, archived: true })).includes(sessionId))
  const refused = await h.call('l00AgentInput', { sessionId, marker: 'external-after-close', how: 'followup' })
  assert.equal(refused.live, true)
  assert.match(refused.error?.message, /\(closed/)
  await sleep(L00.budget.settleMs)
  const after = await observe()
  assert.deepEqual([after.status, after.requests, after.nextStep, after.nextTurn], [D.idle, live.requests, [], []])
  assert.deepEqual(await timeline(), before)
})
