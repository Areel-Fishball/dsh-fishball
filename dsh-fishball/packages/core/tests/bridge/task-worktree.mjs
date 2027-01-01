/**
 * Every session of a task starts in the task's Git worktree (DESIGN §47), the bridge half: core puts the worktree's name into
 * every start that has a task, hides the argument and the closing tool from every model, tells the session of it in one note,
 * refuses a target that cannot do it, and hands what the start answered to the board's attach.
 * Techniques: EP and BVA on the task id as a name, DT (who calls x what it passes), EP (schemas, answers). World and call
 * paths: required-task-start.mjs (a fake link, a fake task port). Expected values come from the requirement only.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { MCP, TASK_START } from '../../contracts/constants.js'
import { world } from './required-task-start.mjs'

const ID = 'WORKTREE-BRIDGE'
const START = MCP.tools.sessionStart
const CLOSE = 'worktree_close'
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
const ARGS = Object.freeze({ folder: '/fbtest/repo', title: 'T', message: 'fbtest: do it', attachments: [] })
const SESSION = 'fbtest-session-1'
const MADE = Object.freeze({ repository: '/fbtest/repo', branch: 'fishball/t_1', path: '/fbtest/repo/.agents/worktrees/t_1' })
const START_SCHEMA = Object.freeze({ type: 'object', properties: { folder: { type: 'string' }, worktree: { type: 'string' } }, required: ['folder'], additionalProperties: false })

/** What the connector got for one start of `taskId`, by the scoped client or by the task's model. */
async function sent(taskId, { via = 'call', ...more } = {}) {
  const w = await world()
  const answer = await w[via](START, { ...ARGS, ...more, taskId })
  assert.equal(answer.ok, true, JSON.stringify(answer))
  const calls = w.link.sent(START)
  assert.equal(calls.length, 1)
  return calls[0].args
}

export function registerTaskWorktreeCases() {
  caseTest(ID, 'EP/BVA 1', 'a start carries the task\'s id as its worktree, the same for every start of the task; an id that is no such name gives a valid one, the same each time and another for another task', async () => {
    for (const id of ['x', 't_fbtest-1', 't_20000000-0000-4000-8000-000000000001', 'a'.repeat(80)]) {
      for (const via of ['call', 'execute']) assert.equal((await sent(id, { via })).worktree, id)
    }
    const odd = ['a'.repeat(81), 'b'.repeat(81), '_t', '-t', 't.1', 't/1', '../t', 't 1', 'ä', 'x\n']
    const names = []
    for (const id of odd) {
      const [one, two] = [(await sent(id)).worktree, (await sent(id, { via: 'execute' })).worktree]
      assert.match(one, NAME, JSON.stringify(id))
      assert.equal(one, two, JSON.stringify(id))
      names.push(one)
    }
    assert.equal(new Set(names).size, odd.length)
  })

  caseTest(ID, 'EP 2', 'the model\'s start shows no worktree and a caller that passes one is not obeyed', async () => {
    const w = await world({ schemas: { [START]: START_SCHEMA } })
    const shown = w.parameters(START)
    assert.deepEqual(Object.keys(shown.properties).sort(), ['folder', 'stepId', 'taskId', 'work_preset'])
    assert.deepEqual([...shown.required].sort(), ['folder', 'taskId'])
    for (const via of ['call', 'execute']) assert.equal((await sent('t_1', { via, worktree: 'fbtest-mine' })).worktree, 't_1', via)
  })

  caseTest(ID, 'DT 3', 'worktree_close is offered to no model; the board\'s own client reaches it with exactly its arguments and no task', async () => {
    const w = await world()
    w.link.listChanged([...w.link.tools(), { name: CLOSE, inputSchema: { type: 'object', properties: {} } }])
    w.link.answers[CLOSE] = () => ({ ok: true, state: 'merged', into: 'main' })
    for (const kind of ['main', 'task', 'project']) {
      assert.equal(w.offers(kind, CLOSE), false, kind)
      const text = JSON.stringify(w.definitions(kind))
      assert.ok(!text.includes(CLOSE), kind + ': named in another tool\'s text')
    }
    assert.equal(w.offers('main', MCP.tools.sessionsList), true, 'control: main has its other tools')
    const args = { repository: '/fbtest/repo', worktree: 't_1', merge: true, message: 'T' }
    assert.equal((await w.facade.bridge('fishball-taskboard', [CLOSE]).call(CLOSE, args)).state, 'merged')
    assert.deepEqual(w.link.sent(CLOSE).map((call) => call.args), [args])
  })

  caseTest(ID, 'EP 4', 'the first message ends with one note about the worktree, the same for every start, and nothing else of the start changes', async () => {
    const { worktree: _name, message, ...rest } = await sent('t_1', { model: 'fbtest/model' })
    const { message: given, ...others } = ARGS
    assert.deepEqual(rest, { ...others, model: 'fbtest/model' })
    assert.ok(message.startsWith(given), message)
    const note = message.slice(given.length)
    assert.match(note, /worktree/i)
    const long = 'fbtest: first line\n\n  worktree  \n'
    const other = (await sent('t_2', { message: long, via: 'execute' })).message
    assert.equal(other, long + note, 'another task, another message, the model\'s own call')
  })

  caseTest(ID, 'EP 5', 'a target whose session_start takes no worktree: the start is refused, nothing is sent or attached, and the answer says what to update', async () => {
    for (const schema of [{ type: 'object', properties: { folder: { type: 'string' } } }, { type: 'object', properties: {} }, { type: 'object' }]) {
      for (const via of ['call', 'execute']) {
        const w = await world({ schemas: Object.fromEntries(Object.values(TASK_START.tools).map((tool) => [tool, schema])) })
        const answer = await w[via](START, { ...ARGS, taskId: 't_1' })
        assert.equal(answer.ok, false)
        assert.ok(typeof answer.code === 'string' && answer.code !== '')
        assert.match(answer.message, /dsh-agent-connector/)
        assert.match(answer.message, /update/i)
        assert.deepEqual([w.link.calls, w.portCalls('attach')], [[], []])
      }
    }
  })

  caseTest(ID, 'DT 6', 'the worktree the start answered reaches the board\'s attach with its name; an answer without one attaches without, and the caller sees the answer as it is', async () => {
    const answer = { ok: true, sessionId: SESSION, managed: true, running: true }
    const worktree = { ...MADE, folder: MADE.path + '/app', created: true, uncommitted: 2, from: 'main' }
    for (const taskId of ['t_1', 't 1']) {
      const w = await world({ startAnswer: { ...answer, worktree } })
      assert.deepEqual(await w.call(START, { ...ARGS, taskId }), { ...answer, worktree })
      const [{ args }] = w.portCalls('attach')
      const { name } = args.worktree
      assert.deepEqual(args, { taskId, targetId: 'fbtest-target-1', endpointEpoch: 'fbtest-epoch-1', sessionId: SESSION, worktree: { name, ...MADE } })
      assert.equal(name, w.link.sent(START)[0].args.worktree, 'the name it was started with')
    }
    const none = await world({ startAnswer: answer })
    await none.call(START, { ...ARGS, taskId: 't_1' })
    assert.equal(Object.hasOwn(none.portCalls('attach')[0].args, 'worktree'), false)
  })
}
