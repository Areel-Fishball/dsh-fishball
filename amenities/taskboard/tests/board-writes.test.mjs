// What a board write answers its session: the card's id, title, status, version and allowed status changes, the watch's state
// and the current steps, never the card's texts, which stay in the conversation with every write (measured 2026-12-25: 430 to
// 1,000 tokens a write). And what a board tool shows the model of its arguments: which are required and their types, while the
// board itself still reads what it always read. Black box, from the requirements only; world: ./ps1-worker/world.mjs.
// Techniques: EP (each write of a manager and of a task session), decision table (argument given as its type / as JSON text / missing).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, taskRecord, tid } from './tb2a/world.mjs'
import { P, T1, W1, accepted, fixture, json, procedureTask, world } from './ps1-worker/world.mjs'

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
  const step = async (more) => { const args = { taskId: id, ...more }; return read(await w.infoOf(P.own), W1.step, args, await w.manage(P.own, W1.step, args)).task.procedure }
  for (const stepId of [left, right]) {
    const now = await step({ stepId, action: 'skip', note: 'fbtest not needed' })
    assert.deepEqual([now.stage, now.steps.map((item) => item.id)], [0, [left, right]])
    // DESIGN §53.4: the owner decides on a card; both skipped, the next stage opens.
    await w.ownerAnswers(['Skip This Step'])
  }
  const next = await step({ action: 'revise', stages: [{ steps: [{ name: 'Last' }] }] })
  assert.equal(next.stage, 1)
  assert.deepEqual(next.steps.map(({ id: stepId, name }) => [typeof stepId, name]), [['string', 'Later']])
})

test('SHORT-EP-03 a task session\'s report, addition and block answer in short, and its read of its own card whole', async (t) => {
  const w = await world(t, { doc: fixture({ led: [CARD], tasks: [card(P.own, { taskSessionId: 'session-fishball-task-fbtest-' + CARD })] }) })
  const info = await w.taskInfoOf(CARD)
  for (const [tool, args] of [['taskboard_report_own', { text: 'fbtest half way' }], ['taskboard_append_own', { text: 'fbtest also this' }], ['taskboard_block_own', { block: { reason: 'fbtest waits', hook: { kind: 'time', at: Date.now() + 86_400_000 } } }]]) said(w, read(info, tool, args, await w.own(CARD, tool, { taskId: CARD, ...args })), tool)
  assert.equal(read(info, 'taskboard_read_own', {}, await w.own(CARD, 'taskboard_read_own', { taskId: CARD })).task.goal, LONG.goal)
})

const REQUIRED = Object.freeze({
  taskboard_add: ['tasks'], taskboard_update: ['id'], taskboard_append: ['id', 'text'],
  taskboard_task: ['action', 'taskId'], taskboard_watch: ['action', 'id'], taskboard_procedure: ['action'], taskboard_step: ['taskId', 'action'], taskboard_project: ['action'], taskboard_project_exchange: ['action', 'text'],
})
const MAIN_ONLY = Object.freeze({ taskboard_project_message: ['project', 'text'] })
const TYPES = Object.freeze({ id: 'string', text: 'string', taskId: 'string', action: 'string', status: 'string', tasks: 'array', stages: 'array', block: 'object', review: 'object', expectedVersion: 'integer' })

for (const [label, manager, wanted] of [['main', P.default, { ...REQUIRED, ...MAIN_ONLY }], ['a Project session', P.own, REQUIRED]]) {
  test('ARGS-EP-01 ' + label + ': each board tool shows which arguments it cannot do without, and the types of its fields', async (t) => {
    const { tools } = await (await world(t)).infoOf(manager)
    for (const [name, fields] of Object.entries(wanted)) assert.deepEqual([...(tools.get(name).parameters.required ?? [])].sort(), [...fields].sort(), name)
    for (const name of [W1.read, 'set_project_icon', 'taskboard_project_search']) assert.deepEqual(tools.get(name).parameters.required ?? [], [], name)
    for (const [name, { parameters }] of tools) {
      for (const [field, shown] of Object.entries(parameters.properties)) {
        if (TYPES[field] !== undefined) assert.equal(shown.type, TYPES[field], name + '.' + field)
        assert.ok(shown.description, name + '.' + field + ' keeps its description')
        if (shown.type === 'array') assert.ok(shown.items, name + '.' + field + ' says of what')
      }
    }
  })
}

test('ARGS-DT-01 what the board reads does not change: lists and objects as such or as JSON text are taken, and a missing required argument is the board\'s own refusal', async (t) => {
  const w = await world(t)
  const item = { title: 'fbtest one', goal: 'g', criteria: 'c', background: 'b', status: S.inProgress }
  for (const tasks of [[item], json([item])]) assert.equal(accepted(await w.manage(P.own, TB2A.tool.add, { tasks })).created.length, 1)
  accepted(await w.manage(P.own, W1.update, { id: T1.own, expectedVersion: String(w.task(T1.own).version), note: 'fbtest' }))
  for (const [tool, args] of [[TB2A.tool.add, {}], [W1.update, { note: 'x' }], ['taskboard_append', { id: T1.own }]]) {
    const out = await w.manage(P.own, tool, args)
    assert.deepEqual([out.ok, typeof out.code, typeof out.field], [false, 'string', 'string'], tool + ': ' + json(out))
  }
})
