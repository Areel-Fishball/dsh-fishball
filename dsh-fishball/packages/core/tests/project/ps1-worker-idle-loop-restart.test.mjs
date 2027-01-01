/**
 * LOOP (./owner-answer/loop.mjs has the rule) across a cold restart: after the manager was told once and twice in vain, and after the
 * owner was asked. A restart starts no new count: the manager is told only as often as was left (3 - n), then the owner is asked, and
 * then nobody runs. Technique: BVA over the restart point, for a Project's task and a Default one. (The end of the third telling's turn
 * is itself the owner's question, so there is no point between them.)
 */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { boot, createProject, createTask, history, quiet, restart, when } from './owner-answer/harness.mjs'
import { LOOP, assertEnd, countsOf, heardBy, runsOut, standsStill } from './owner-answer/loop.mjs'

const OPTIONS = Object.freeze({ timeout: 500_000 })
/** Long enough to stop between two tellings. */
const QUIET_SECONDS = 4
const ASKED = 'asked'
let h
after(() => h?.stop())

for (const point of [1, 2, ASKED]) test('LOOP-RESTART-BVA ' + (point === ASKED ? 'after the owner was asked: no further turn of anyone' : 'after the manager was told ' + point + ' time(s) in vain: exactly ' + (LOOP.tellings - point) + ' more, then the owner is asked') + ', a Project\'s task and a Default one', OPTIONS, async (t) => {
  await h?.stop()
  let main
  ;({ h, main } = await boot(undefined, { quietWindowSeconds: QUIET_SECONDS }))
  const project = await createProject()
  await quiet(main, project.session)
  const tasks = await Promise.all([createTask(project.session), createTask(main)])
  const rows = [{ name: 'Project', manager: project.session, task: tasks[0] }, { name: 'Default', manager: main, task: tasks[1] }]
  const managers = () => Promise.all(rows.map(async ({ manager }) => (await history(manager)).started))
  if (point === ASKED) await runsOut(rows, 'before the restart')
  else for (const { manager, task } of rows) await when(async () => (await heardBy(manager, task)).length >= point && (await history(manager)).live === 'idle', 'told ' + point + ' time(s)')
  const before = await Promise.all(rows.map(({ task }) => countsOf(task)))
  const heardBefore = await Promise.all(rows.map(async ({ manager, task }) => (await heardBy(manager, task)).length))
  assert.deepEqual(heardBefore, rows.map(() => (point === ASKED ? LOOP.tellings : point)), 'harness: stopped at the point')
  const turnsBefore = await managers()
  ;({ h } = await restart())
  await runsOut(rows, 'after the restart')
  await standsStill(rows, 'after the restart', { windowSeconds: QUIET_SECONDS })
  for (const [i, row] of rows.entries()) {
    t.diagnostic('point ' + point + ', ' + row.name + ': told before/in all ' + heardBefore[i] + '/' + (await heardBy(row.manager, row.task)).length)
    await assertEnd(row, before[i])
  }
  if (point === ASKED) assert.deepEqual(await managers(), turnsBefore, 'the managers')
})
