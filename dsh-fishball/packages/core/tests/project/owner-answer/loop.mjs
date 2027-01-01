/**
 * Shared by the LOOP suites (the lead, 2026-12-23, round 7; the rule is DESIGN §46.3 and §46.5 since 2026-12-31), real core and real
 * board: an in-progress task whose own session completes every turn without doing anything about the task. The rule: the board reminds
 * that session of nothing. Its manager is told that the task stands still, up to three times, once per completed turn of its own; then
 * the task waits for the owner's answer to one question, and nobody gets a further turn. The manager here does nothing either.
 */
import assert from 'node:assert/strict'
import * as K1 from 'fishball-test-helpers/connector-contract/mcp-schema'
import { json } from '../../c06/fixture.mjs'
import { nameOf } from '../ps1-worker/fixture.mjs'
import { call, carrying, createTask, history, idle, next, sleep, taskOf, when } from './harness.mjs'

export const LOOP = Object.freeze({ tellings: 3, stills: 3, watchWindows: 10, word: /needs? your follow-up/, stillness: 'still', ownerAnswer: 'userFeedback' })
/** {turns, reminders} of a task's session. */
export async function countsOf({ session }) {
  const { started, messages } = await history(session)
  return { turns: started, reminders: messages.filter((message) => LOOP.word.test(message.text)).length }
}
/** The manager's waking messages about the task (its live board context is none). */
export const heardBy = async (manager, task) => (await carrying(manager, task.id)).filter((message) => message.wakes.length > 0 && !message.text.includes('oard snapshot'))
/** The stillnesses of the task its manager was asked about, one request each. */
export const stillsOf = async ({ id }) => ((await taskOf(id)).exchanges ?? []).filter((item) => item.about === LOOP.stillness)
/** Whether the task, or a step of it, waits for the owner's answer. */
export async function asksOwner({ id }) {
  const task = await taskOf(id)
  return [task, ...(task.procedure?.stages ?? []).flatMap(({ steps }) => steps)].some(({ status, block }) => status === 'blocked' && block?.hook?.kind === LOOP.ownerAnswer && block.unlockedAt === undefined)
}
/** Waits until the owner is asked about every task and nobody is in a turn. */
export async function ownerAsked(rows, where) {
  for (const { name, manager, task } of rows) {
    try { await when(() => asksOwner(task), where + ', ' + name + ': the owner is asked') } catch (error) {
      const { status, exchanges } = await taskOf(task.id)
      throw new assert.AssertionError({ message: error.message + ': ' + json({ status, told: (await heardBy(manager, task)).length, requests: exchanges?.map(({ about, state }) => [about, state]) }) })
    }
  }
  for (const session of new Set(rows.flatMap(({ manager, task }) => [manager, task.session]))) await idle(session)
}
/** Waits until every task has come to its end: its manager told and the owner asked. Answers what each task's session had been given when its manager was first told. */
export async function runsOut(rows, where) {
  const atRest = []
  for (const { name, manager, task } of rows) {
    await when(async () => (await heardBy(manager, task)).length > 0, where + ', ' + name + ': its manager is told')
    atRest.push(await countsOf(task))
  }
  await ownerAsked(rows, where)
  return atRest
}
/** One row at its end: its manager was told three times, and from the first time on its session got no turn and no reminder. */
export async function assertEnd({ name, manager, task }, atRest) {
  const heard = await heardBy(manager, task)
  assert.equal(heard.length, LOOP.tellings, name + ': its manager is told ' + LOOP.tellings + ' times: ' + json(heard))
  assert.deepEqual(await countsOf(task), atRest, name + ': its session is left alone')
}
/**
 * Nothing moves any more: no turn of any task's session and none of its manager. A telling too many comes one quiet window after the
 * last turn's end, so ten windows (five of a longer one) after everything is idle show it.
 */
export async function standsStill(rows, where, { windowSeconds = 1 } = {}) {
  const watchMs = Math.max(LOOP.watchWindows, 5 * windowSeconds) * 1_000
  await sleep(2_000)
  const sessions = [...new Set(rows.flatMap(({ manager, task }) => [manager, task.session]))]
  const turns = async () => Object.fromEntries(await Promise.all(sessions.map(async (id) => [id, (await history(id)).started])))
  const before = await turns()
  await sleep(watchMs)
  assert.deepEqual(await turns(), before, where + ': no turn of anyone for ' + watchMs / 1000 + ' s')
}

/** What a session that does nothing about its task may look like; `h` the host, `fake` a DSH with its target view `target`. */
export const waysOf = ({ h, fake, target }) => Object.freeze({
  'the same words': {},
  'different words': { act: (task) => h.call('oaIdles', { sessionId: task.session }) },
  'only reads': { act: (task) => h.call('oaIdles', { sessionId: task.session, reads: [{ tool: 'taskboard_read_own', args: { taskId: task.id } }, { tool: nameOf(target, K1.TOOL.sessionsList), args: {} }] }) },
  'an idle worker attached': { act: async (task, manager) => {
    const sessionId = 'fbtest-worker-' + next('w').replace(/\W+/g, '-')
    fake.box.workers.add(sessionId)
    await call(manager, 'taskboard_attach', { taskId: task.id, sessionId, target: target.targetId })
  } },
  'two open steps': { step: true },
})
export const WAYS = Object.freeze(Object.keys(waysOf({})))
export async function rowOf(name, manager, { step = false, act } = {}) {
  const task = await createTask(manager, step, { parallel: true, during: act && ((made) => act(made, manager)) })
  return { name, manager, task }
}
