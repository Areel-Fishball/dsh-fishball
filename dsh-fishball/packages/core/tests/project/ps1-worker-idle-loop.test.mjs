/**
 * LOOP (./owner-answer/loop.mjs has the rule), without a restart: a Project's task and a Default one whose session ends every turn
 * alike, with different words, or after only reading; one with an idle worker attached; one with two open steps. Its session is left
 * alone, its manager is told three times, the owner gets one question about it, and then nobody runs. Technique: DT (what it does x
 * manager x what is attached).
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { frame } from '../c06/fixture.mjs'
import { connect, json, workerTarget } from './ps1-worker/fixture.mjs'
import { boot, createProject, quiet, taskOf } from './owner-answer/harness.mjs'
import { LOOP, WAYS, assertEnd, countsOf, heardBy, rowOf, runsOut, standsStill, waysOf } from './owner-answer/loop.mjs'

const OPTIONS = Object.freeze({ timeout: 500_000 })
let h
let main
let fake
let target
let project
before(async () => {
  ({ h, main } = await boot())
  fake = await workerTarget('fbtest-idle-loop')
  target = await connect(h, fake)
  project = await createProject()
  await quiet(main, project.session)
}, OPTIONS)
after(async () => { await h?.stop(); await fake?.stop().catch(() => {}) })

test('LOOP-DT a task whose session does nothing, a Project\'s and a Default one each: ' + WAYS.join(', ') + ': from then on its session is left alone, its manager is told ' + LOOP.tellings + ' times, the owner is asked once, then nobody runs', OPTIONS, async (t) => {
  const rows = []
  for (const [who, manager] of [['Project', project.session], ['Default', main]]) for (const [name, options] of Object.entries(waysOf({ h, fake, target }))) rows.push(await rowOf(who + ', ' + name, manager, options))
  const atRest = await runsOut(rows, 'no restart')
  await standsStill(rows, 'no restart')
  const { cards } = await frame(h)
  for (const [i, row] of rows.entries()) await t.test(row.name, async () => {
    t.diagnostic(row.name + ': ' + json({ ...await countsOf(row.task), managerTold: (await heardBy(row.manager, row.task)).length }))
    await assertEnd(row, atRest[i])
    const { title } = await taskOf(row.task.id)
    assert.equal(cards.flatMap(({ questions }) => questions).filter(({ question }) => question.includes(title)).length, 1, 'one question to the owner')
  })
})
