// Two sentences a session was given that did not fit the rest of what it is told (2026-12-25; from the requirement only). A task session is
// told to report its plan and its progress, while the report tool said that progress is never a report. A Project session is told that it has
// no schedule, but not who sets a reminder the owner asks it for. World: ./ps1-worker/world.mjs. Technique: EP (role).
import assert from 'node:assert/strict'
import test from 'node:test'
import { guideText } from './tb2a/world.mjs'
import { P, T1, W1, accepted, world } from './ps1-worker/world.mjs'

test('WORDS-EP-01 the report tool takes a plan and progress, says a final chat text does not reach the manager, and that the new report stands for the old one', async (t) => {
  const w = await world(t)
  accepted(await w.act(P.own, W1.action.start, { taskId: T1.own }))
  const { description } = (await w.taskInfoOf(T1.own)).tools.get('taskboard_report_own')
  for (const pattern of [/your plan, how far the work is/, /final chat text does not reach your manager/, /replaces your card's previous latest report/]) assert.match(description, pattern)
  assert.doesNotMatch(description, /progress[^.]*never reports/)
})
test('WORDS-EP-02 a Project session, which has no schedule tool, makes a reminder at a set time a blocked task with a time hook; main has the tool and is told no such thing', async (t) => {
  const w = await world(t)
  const project = await w.infoOf(P.own)
  assert.match(guideText(project), /a reminder or a routine at a set time, add a task with status blocked and a time hook/)
  assert.deepEqual([...project.tools.keys()].filter((name) => name.startsWith('own_schedule')), [])
  assert.doesNotMatch(guideText(await w.infoOf(P.default)), /a reminder or a routine at a set time, add a task/)
})
