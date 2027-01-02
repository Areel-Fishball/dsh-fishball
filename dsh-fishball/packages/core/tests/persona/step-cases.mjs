/**
 * Who runs a task's procedure, and who judges why a session stopped, in the Task's role text (DESIGN §53, 2027-01-02; TASK_PERSONA_ROLE). What a
 * manager is told of it is the board's own (taskboard tests/step-stops.test.mjs). The patterns only find §53's rules in prose.
 *
 * | id              | technique               | requirement                                                                              |
 * |-----------------|-------------------------|------------------------------------------------------------------------------------------|
 * | STEP-PERS-EP-01 | EP (Task)               | §53.1, §53.2: the board opens a step's session, gives it its work, ends the step and opens the next stage |
 * | STEP-PERS-EP-02 | EP (Task)               | §53.1, §53.3, §53.4: what is left to the task session: where, a stopped step, a judgement, redo; a skip is the owner's |
 * | STEP-PERS-EP-03 | EP (invalid: old rule)  | §53.1, §53.3: it is not told any more to start, give or end a step                        |
 * | STEP-PERS-DT-01 | DT (whose stop)         | §53.6: woken by a stop below it judges the reason first, and sends the same session back where it is none; its own is judged alike |
 */
import assert from 'node:assert/strict'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { PERSONA_BOLD, STEP_RULE as R } from './constants.mjs'

const roleText = async (role) => (await importBound(PERSONA_BOLD.module))[role]
const missing = (text, patterns) => patterns.filter((pattern) => !pattern.test(text)).map(String)
/** The one line of a role text that matches `topic`. */
async function ruleLine(role, topic) {
  const lines = (await roleText(role)).split(PERSONA_BOLD.lineBreak).filter((line) => topic.test(line))
  assert.equal(lines.length, 1, role + ' states it in one line: ' + JSON.stringify(lines))
  return lines[0]
}
const procedureLine = () => ruleLine(R.task, /\bmay follow a procedure\b/i)

export function registerStepCases() {
  caseTest('STEP-PERS-EP-01', R.task, 'the board runs its procedure: it opens each step\'s work session, gives it its work, ends the step when that is handed in, and opens the next stage', async () => {
    assert.deepEqual(missing(await procedureLine(), [/\bboard runs it\b/i, /\bopens a work session for each step\b/i, /\bgives it its work\b/i, /\bends the step when that session hands it in\b/i, /\bopens the next stage\b/i]), [])
  })
  caseTest('STEP-PERS-EP-02', R.task, 'left to it: where the steps run, a step whose session stopped before it was done, one it is asked to judge, one to be done again; a step is left out only by the owner, and later stages are its manager\'s to change', async () => {
    const line = await procedureLine()
    assert.ok(line.includes(R.place), 'the call: ' + line)
    assert.deepEqual(missing(line, [/\bstopped before it was done\b/i, /\basks you to judge\b/i, /\bdone again\b[^.]*"redo"/i, /\bleft out only when the owner says so\b[^.]*"skip" asks them\b/i,
      /\blater stages are changed only by your Project manager\b/i]), [], line)
  })
  caseTest('STEP-PERS-EP-03', R.task, 'it is not told any more that it runs the steps, gives a session the next one, or does those after the acceptance itself', async () => {
    const text = await roleText(R.task)
    assert.deepEqual(R.gone.filter((pattern) => pattern.test(text)).map(String), [])
  })
  caseTest('STEP-PERS-DT-01', R.task, 'woken by a stop below it, it judges the reason first: real is only what that session can neither do, decide nor get itself; else the same session goes back to work', async () => {
    const line = await ruleLine(R.task, /\bwork session stops before its work is done\b/i)
    assert.deepEqual(missing(line, [/\bjudge its reason first\b/i, /\breal is only what it can neither do, decide nor get itself\b/i, /\bsend the same session back to work and say what to do\b/i,
      /\bWork left over\b[^.]*\bquestion you can answer\b[^.]*\breport of progress\b[^.]*\bnone\b/i, /\bask your Project manager, or ask to wait\b/i]), [], line)
  })
  caseTest('STEP-PERS-DT-01', R.task, 'its own reason to end a turn is judged alike by its manager', async () => {
    assert.deepEqual(missing(await ruleLine(R.task, /\bNever end a turn with work left\b/i), [/\bmanager judges your reason\b/i, /\bstop only for what you can neither do, decide nor get yourself\b/i]), [])
  })
}
