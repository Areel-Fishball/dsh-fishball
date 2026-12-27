/**
 * No model is asked for a title of Fishball's sessions (the owner, 2026-12-27; DESIGN §25 "Session titles"): core's patch switches
 * DSH's `session-title-llm` row off and leaves the title service. Real core and task board in one booted DSH; only the model is
 * scripted, and it records every call DSH makes on its own with its purpose.
 *
 * | id | technique | input | expected |
 * |---|---|---|---|
 * | TITLE-SYS-EP-01 | EP over the kinds of session | the owner's first message to main, a Project session, a task session | answered, and no call for a title |
 * | TITLE-SYS-DT-01 | DT (the probe) | DSH's row switched on again by the owner's profile | the same first message is one call for a title |
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boot, createProject, createTask, history, idle, next, sleep, when } from './owner-answer/harness.mjs'

const TITLE = Object.freeze({ purpose: 'session-title', row: 'session-title-llm', settleMs: 2_000, caseMs: 300_000 })

async function says(h, sessionId, text) {
  const { started } = await history(sessionId)
  await h.call('oaOwnerSays', { sessionId, text })
  await when(async () => (await history(sessionId)).started > started, 'the message starts a turn')
  await idle(sessionId)
  await sleep(TITLE.settleMs)
}
const asked = (h) => h.call('aux', { purpose: TITLE.purpose })

test('TITLE-SYS-EP-01 the first message to main, a Project session and a task session asks no model for a title', { timeout: TITLE.caseMs }, async (t) => {
  const { h, main } = await boot({ taskSessions: true })
  t.after(() => h.stop())
  const project = await createProject()
  const task = await createTask(project.session)
  for (const [kind, sessionId] of Object.entries({ main, project: project.session, task: task.session })) {
    await says(h, sessionId, next('first words of ' + kind))
    assert.deepEqual(await asked(h), [], kind)
  }
})

test('TITLE-SYS-DT-01 with DSH\'s row on again, the same message is one call for a title', { timeout: TITLE.caseMs }, async (t) => {
  const { h, main } = await boot({ taskSessions: true }, { overlay: [{ id: TITLE.row, disabled: false }] })
  t.after(() => h.stop())
  await says(h, main, next('first words'))
  assert.deepEqual((await asked(h)).map(({ sessionId }) => sessionId), [main])
})
