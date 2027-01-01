/**
 * LOOP (./owner-answer/loop.mjs has the rule) when a turn lasts longer than the wake queue's quiet window, as real turns do (the live
 * run of 24d678ca3, item 4: the reminders never stopped). A notice that comes while a turn runs waits for its end, so the manager's next
 * telling is handed over at the moment the board judges the last one. Only the real core has that order; the variants (which turns
 * fail, are stopped or cut, what starts the count again) are the board's fast rows (fishball-taskboard accept-still).
 *
 * Techniques: EP (one unit of work, two open steps; a Project's task, a Default one), state transition (a turn cut by a restart).
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { json } from './ps1-worker/fixture.mjs'
import { boot, createProject, createTask, history, quiet, restart, when } from './owner-answer/harness.mjs'
import { LOOP, assertEnd, countsOf, heardBy, runsOut, standsStill } from './owner-answer/loop.mjs'

const OPTIONS = Object.freeze({ timeout: 200_000 })
/** Core's quiet window here is one second. */
const LONG_MS = 2_500
let h
let main
let project
before(async () => {
  ({ h, main } = await boot())
  project = await createProject()
  await quiet(main, project.session)
}, OPTIONS)
after(() => h?.stop())

/** Every session's turns take long: the tasks', the Project's and main's. */
const longTurns = () => h.call('oaSlow', { prefix: 'session-fishball-', ms: [LONG_MS] })
async function assertRow(t, row, atRest) {
  t.diagnostic(row.name + ': ' + json({ ...await countsOf(row.task), managerTold: (await heardBy(row.manager, row.task)).length }))
  await assertEnd(row, atRest)
}

test('LOOP-LONG-EP every turn is longer than the quiet window, the brief\'s too: a Project\'s task, and a Default one with two open steps: its manager told ' + LOOP.tellings + ' times each, the owner asked, then nobody runs', OPTIONS, async (t) => {
  await longTurns()
  const [plain, steps] = await Promise.all([createTask(project.session), createTask(main, true, { parallel: true })])
  const rows = [{ name: 'a Project\'s task', manager: project.session, task: plain }, { name: 'a Default task, two open steps', manager: main, task: steps }]
  const atRest = await runsOut(rows, 'long turns')
  await standsStill(rows, 'long turns')
  for (const [i, row] of rows.entries()) await assertRow(t, row, atRest[i])
})

test('LOOP-LONG-ST the manager\'s long turn with the second telling is cut by a cold restart: it is run on once and counts once; ' + LOOP.tellings + ' tellings in all, the owner asked, then nobody runs', OPTIONS, async (t) => {
  await longTurns()
  const row = { name: 'completes, then cut', manager: project.session, task: await createTask(project.session) }
  const turns = async () => { const { started, ended } = await history(row.manager); return [started, ended] }
  await when(async () => { const [started, ended] = await turns(); return (await heardBy(row.manager, row.task)).length === 1 && started === ended }, 'the first telling is over')
  await h.call('oaHoldNext', { sessionId: row.manager })
  await when(async () => (await heardBy(row.manager, row.task)).length === 2 && h.call('oaHeld', { sessionId: row.manager }), 'the second telling is held')
  const atRest = await countsOf(row.task)
  const [started] = await turns()
  ;({ h, main } = await restart())
  await longTurns()
  await runsOut([row], 'after the restart')
  await standsStill([row], 'after the restart')
  await assertRow(t, row, atRest)
  assert.equal((await turns())[0], started + 2, 'the cut turn run on, and one more for the third telling')
})
