/**
 * A task's result while its Project session's model cannot be reached, real core and real board, black box (DESIGN §46.5 "Nobody
 * acts"): a telling whose turn fails is told again at once, and after the third the result goes to the owner's review card
 * (`direct: 'unanswered'`), without anybody writing to that session. What the board does with every kind of request is the
 * board's own accept-unsettled.test.mjs; what such a turn loses for good is ./ps1-worker-model-away.test.mjs.
 *
 * A turn fails here in that file's two ways: before DSH put the message into the history, and after it took it along.
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { frame, json } from '../c06/fixture.mjs'
import { boot, call, createProject, history, next, quiet, sleep, taskOf, when } from './owner-answer/harness.mjs'

const OPTIONS = Object.freeze({ timeout: 120_000 })
const TELLS = 3
const CARD = Object.freeze({ goal: 'fbtest goal', criteria: 'fbtest criteria', background: 'fbtest background' })
const AWAY = Object.freeze({
  'a model DSH does not know': (good) => ({ provider: good.provider, model: 'fbtest-no-such-model' }),
  'an effort the model does not support': (good) => ({ provider: good.provider, model: good.model, reasoningEffort: 'fbtest-no-such-effort' }),
})
/** A task session's first turn lasts longer than the harness needs to submit in it. */
const FIRST_TURN_MS = 3_000
let h
let main
let project
before(async () => {
  ({ h, main } = await boot({ taskSessions: false }))
  project = await createProject()
  await h.call('oaSlow', { prefix: 'session-fishball-task-', ms: [FIRST_TURN_MS] })
  await quiet(main, project.session)
}, OPTIONS)
after(() => h?.stop())

for (const [way, choose] of Object.entries(AWAY)) test('ACU-CORE-ST a result whose Project session\'s every turn fails, ' + way + ': three failed turns, then the owner has its review card, and nobody wrote to that session', OPTIONS, async () => {
  const good = await h.call('oaModel', { sessionId: project.session })
  const { created: [{ id }] } = await call(project.session, 'taskboard_add', { tasks: [{ title: next('task'), ...CARD, status: 'in_progress' }] })
  await quiet(project.session)
  const before = await history(project.session)
  await h.call('oaSelectModel', { sessionId: project.session, ...choose(good) })
  await call(project.session, 'taskboard_task', { action: 'start', taskId: id })
  const { taskSessionId } = await taskOf(id)
  await call(taskSessionId, 'taskboard_submit_own', { taskId: id, review: { whatToReview: 'fbtest result', howToVerify: 'fbtest look' } })
  const { review } = await when(async () => { const task = await taskOf(id); return task.review?.direct !== undefined && task }, 'the result is the owner\'s')
  assert.deepEqual([review.direct, review.passed], ['unanswered', undefined], json(review))
  assert.ok((await frame(h)).cards.some(({ cardId }) => cardId === review.id), 'on the owner\'s review card')
  await sleep(3_000)
  const { ends, started } = await history(project.session)
  assert.deepEqual([ends.slice(before.ended).map(({ kind }) => kind), started - before.started], [Array(TELLS).fill('error'), TELLS], 'three failed turns and no more')
  await h.call('oaSelectModel', { sessionId: project.session, ...good })
})
