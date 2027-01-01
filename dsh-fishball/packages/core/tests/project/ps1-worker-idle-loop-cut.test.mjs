/**
 * LOOP (./owner-answer/loop.mjs has the rule) when the manager answers every stillness with a message that changes nothing, and the
 * turns its messages start do not all complete. DESIGN §46.3: a stillness is a completed turn of the task's own session; the manager is
 * told of three in a row between which nothing about the task changed, and at the next one the owner is asked. A turn cut by a restart is
 * run on by core without a new message (one more turn per restart) and is one stillness once it completes. A turn that ends in an error
 * is none ("出错的不算", the owner, card question-f916811e, 2026-12-24): its manager is told of the failure at once, and the session waits
 * for it. Technique: state transitions, one path per mix with its exact numbers, a Project's task and a Default one each.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, test } from 'node:test'
import { json } from './ps1-worker/fixture.mjs'
import { boot, call, createProject, createTask, idle, next, quiet, restart, when } from './owner-answer/harness.mjs'
import { LOOP, asksOwner, countsOf, heardBy, ownerAsked, standsStill, stillsOf } from './owner-answer/loop.mjs'

const OPTIONS = Object.freeze({ timeout: 500_000 })
/** Long enough to prepare the next turn before it comes, and to answer a stillness before it is told again. */
const QUIET_SECONDS = 4
let h
after(() => h?.stop())

/** The turn each message starts: how often it is cut by a restart before it completes or fails; and how many stillnesses there are in all (the brief's first). */
const COMPLETES = Object.freeze({ cuts: 0 })
const MIXES = Object.freeze([
  // One message, its turn cut three times over its one run, then two that complete.
  { turns: [{ cuts: 3 }, COMPLETES, COMPLETES], stills: LOOP.stills, asked: true },
  { turns: [COMPLETES, { cuts: 1 }, COMPLETES], stills: LOOP.stills, asked: true },
  { turns: [{ cuts: 1 }, COMPLETES, { cuts: 1 }], stills: LOOP.stills, asked: true },
  { turns: [COMPLETES, { cuts: 0, fails: true }], stills: 2, asked: false },
  { turns: [{ cuts: 1, fails: true }], stills: 1, asked: false },
])
const wordsOf = ({ cuts, fails }) => (cuts > 0 ? 'cut by a restart ' + cuts + ' time(s), ' : '') + (fails ? 'fails' : 'completes')
for (const { turns, stills, asked } of MIXES) test('LOOP-CUT-ST the manager answers each stillness with a message; the turns they start: ' + turns.map(wordsOf).join('; then ') + ': told of ' + stills + ' stillness(es), ' + (asked ? 'then the owner is asked' : 'and once of the failure, the owner of nothing') + ', then nobody runs', OPTIONS, async (t) => {
  await h?.stop()
  let main
  ;({ h, main } = await boot(undefined, { quietWindowSeconds: QUIET_SECONDS }))
  const project = await createProject()
  await quiet(main, project.session)
  const tasks = await Promise.all([createTask(project.session), createTask(main)])
  const rows = [{ name: 'Project', manager: project.session, task: tasks[0] }, { name: 'Default', manager: main, task: tasks[1] }]
  const sessions = rows.map(({ task }) => task.session)
  const first = []
  for (const [i, { cuts, fails }] of turns.entries()) {
    for (const { name, manager, task } of rows) {
      await when(async () => (await stillsOf(task)).length === i + 1, name + ': stillness ' + (i + 1))
      await idle(manager)
      if (i === 0) first.push((await countsOf(task)).turns)
      if (cuts > 0) await h.call('oaHoldNext', { sessionId: task.session })
      else if (fails) await h.call('queue', { sessionId: task.session, scripts: [[{ fail: 'QUOTA' }]] })
      await call(manager, 'taskboard_task', { action: 'message', taskId: task.id, text: next('go on') })
    }
    for (let cut = 1; cut <= cuts; cut += 1) {
      for (const sessionId of sessions) await when(() => h.call('oaHeld', { sessionId }), 'turn ' + (i + 1) + ' runs, to be cut (' + cut + ')')
      // What the cut turn does next is said before the host comes up: it runs on at once.
      ;({ h } = await restart((home) => fs.writeFileSync(path.join(home, 'fbtest-next-turns.json'), JSON.stringify({ hold: cut < cuts ? sessions : [], fail: cut === cuts && fails ? sessions : [] }))))
    }
  }
  const failureTold = async ({ manager, task }) => {
    const ids = (await stillsOf(task)).map(({ id }) => id)
    return (await heardBy(manager, task)).filter(({ text }) => !ids.some((id) => text.includes(id)))
  }
  if (asked) await ownerAsked(rows, 'the mix')
  else for (const row of rows) await when(async () => (await failureTold(row)).length > 0, row.name + ': its manager is told of the failure')
  await standsStill(rows, 'the mix', { windowSeconds: QUIET_SECONDS })
  for (const [i, row] of rows.entries()) {
    const counts = await countsOf(row.task)
    t.diagnostic(row.name + ': ' + json({ ...counts, stills: (await stillsOf(row.task)).length }))
    assert.equal((await stillsOf(row.task)).length, stills, row.name + ': stillnesses told')
    assert.equal(counts.turns, first[i] + turns.reduce((sum, { cuts }) => sum + 1 + cuts, 0), row.name + ': one turn for each message, and one for each cut')
    assert.equal(await asksOwner(row.task), asked, row.name + ': the owner is asked')
    assert.equal((await failureTold(row)).length, asked ? 0 : 1, row.name + ': told of a failure')
  }
})
