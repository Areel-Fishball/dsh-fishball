// What a board write answers its session: the card's id, title, status, version and allowed status changes, the watch's state
// and the current steps, never the card's texts, which stay in the conversation with every write (measured 2026-12-25: 430 to
// 1,000 tokens a write). Black box, from the requirements only; world: ./ps1-worker/world.mjs.
// Technique: EP (each write of a manager and of a task session).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, taskRecord, tid } from './tb2a/world.mjs'
import { P, W1, accepted, fixture, json, procedureTask, world } from './ps1-worker/world.mjs'

const S = TB2A.status
const CARD = tid(200)
const TEXTS = Object.freeze({ goal: 'fbtest goal words', criteria: 'fbtest criteria words', background: 'fbtest background words', note: 'fbtest note words' })
const LONG = Object.fromEntries(Object.entries(TEXTS).map(([field, words]) => [field, (words + ' ').repeat(30)]))
const card = (projectId, more = {}) => taskRecord({ id: CARD, projectId, title: 'fbtest long card', ...LONG, ...more })
/** What the model reads of the answer: the tool's own text for its value. */
const read = (info, tool, args, value) => { const [{ text }, ...more] = info.tools.get(tool).output.render(args, accepted(value, tool)); assert.equal(more.length, 0); return JSON.parse(text) }
const noTexts = (answer, label) => { for (const words of Object.values(TEXTS)) assert.ok(!json(answer).includes(words), label + ': the answer repeats ' + words) }
/** What every write says of its card. */
const said = (w, answer, label) => {
  const stored = w.task(CARD), { id, title, status, version, allowed } = answer.task
  assert.deepEqual({ id, title, status, version }, { id: CARD, title: stored.title, status: stored.status, version: stored.version }, label)
  assert.ok(Array.isArray(allowed), label + ': allowed')
  noTexts(answer, label)
}

for (const [label, manager] of [['main', P.default], ['a Project session', P.own]]) {
  test('SHORT-EP-01 ' + label + ': an update, an addition and a watch answer the card in short; the read by its id still answers it whole', async (t) => {
    const w = await world(t, { doc: fixture({ tasks: [card(manager)] }) })
    const write = async (tool, args) => { const answer = read(await w.infoOf(manager), tool, args, await w.manage(manager, tool, args)); said(w, answer, tool + ' ' + json(args)); return answer }
    await write(W1.update, { id: CARD, title: 'fbtest new title' })
    await write('taskboard_append', { id: CARD, text: 'fbtest one more requirement' })
    const prompt = 'fbtest look at the release page'
    const { task: { watch } } = await write(W1.update, { id: CARD, watch: { prompt, everyMinutes: 30 } })
    assert.deepEqual([watch.state, watch.everyMinutes, Object.hasOwn(watch, 'prompt')], ['armed', 30, false])
    assert.equal((await write('taskboard_watch', { action: 'pause', id: CARD })).task.watch.state, 'paused')
    assert.equal((await write(W1.update, { id: CARD, status: S.blocked, block: { reason: 'fbtest later', hook: { kind: 'time', at: Date.now() + 86_400_000 } } })).task.status, S.blocked)
    const [whole] = accepted(await w.manage(manager, W1.read, { taskIds: [CARD] })).tasks
    for (const field of ['goal', 'criteria', 'background']) assert.equal(whole[field], LONG[field], field)
  })
}

test('SHORT-EP-02 a procedure step answers the current stage with its steps\' ids, so the next call can name one', async (t) => {
  const w = await world(t)
  const { id, left, right } = await procedureTask(w)
  const skip = async (stepId) => { const args = { taskId: id, stepId, action: 'skip' }; return read(await w.infoOf(P.own), W1.step, args, await w.manage(P.own, W1.step, args)) }
  const done = await skip(left)
  assert.deepEqual([done.task.procedure.stage, done.task.procedure.steps.map((step) => step.id)], [0, [left, right]])
  const next = (await skip(right)).task.procedure
  assert.equal(next.stage, 1)
  assert.deepEqual(next.steps.map(({ id: step, name }) => [typeof step, name]), [['string', 'Later']])
})

test('SHORT-EP-03 a task session\'s report, addition and block answer in short, and its read of its own card whole', async (t) => {
  const w = await world(t, { doc: fixture({ led: [CARD], tasks: [card(P.own, { taskSessionId: 'session-fishball-task-fbtest-' + CARD })] }) })
  const info = await w.taskInfoOf(CARD)
  for (const [tool, args] of [['taskboard_report_own', { text: 'fbtest half way' }], ['taskboard_append_own', { text: 'fbtest also this' }], ['taskboard_block_own', { block: { reason: 'fbtest waits', hook: { kind: 'time', at: Date.now() + 86_400_000 } } }]]) said(w, read(info, tool, args, await w.own(CARD, tool, { taskId: CARD, ...args })), tool)
  assert.equal(read(info, 'taskboard_read_own', {}, await w.own(CARD, 'taskboard_read_own', { taskId: CARD })).task.goal, LONG.goal)
})
