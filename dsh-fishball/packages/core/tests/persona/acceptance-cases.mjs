/**
 * Who accepts a result, who approves a wait and where a question goes, in the three role texts (DESIGN §46, 2026-12-31): the Task
 * (TASK_PERSONA_ROLE), a Project session (PROJECT_PERSONA_ROLE) and main (PERSONA_ROLE), which is the manager of Default's direct tasks.
 * The patterns only find §46's rules in prose; the hooks and tool inputs are compared as §46.4 writes them.
 *
 * | id            | technique               | requirement                                                                     |
 * |---------------|-------------------------|---------------------------------------------------------------------------------|
 * | ACC-PERS-DT-01 | DT (role x rule)       | §46.1, §46.2: the manager checks every result; it or the owner accepts it        |
 * | ACC-PERS-EP-01 | EP (Task, Project)     | §46.1, §46.2: no task closes its own work, no Project decides as the owner; a send-back says whose words it holds |
 * | ACC-PERS-EP-02 | EP (Task)              | §46.4: a wait is asked for: a time, or needs in words; no other task is named    |
 * | ACC-PERS-EP-03 | EP (Task)              | §46.4: only the owner's card blocks at once; the answer to a wait wakes or not   |
 * | ACC-PERS-EP-04 | EP (Project)           | §46.4: it judges the waits of its tasks                                         |
 * | ACC-PERS-DT-02 | DT (role x rule)       | §46.5: a question climbs level by level, the owner last; no answer is the owner's |
 * | ACC-PERS-EP-05 | EP (Task)              | §46.3: no turn ends standing still; the manager is woken, the task is not reminded |
 * | ACC-PERS-EP-06 | EP (Project)           | §46.3: what wakes it: a result, a request, a task that stands still              |
 * | ACC-PERS-EP-07 | EP (invalid: old rule) | the rules §46 replaced are gone from every role text                            |
 * | ACC-PERS-EP-08 | EP (invalid: old rule) | §46.2 (2027-01-01): no role text says that the owner accepts every result       |
 * | ACC-PERS-EP-09 | EP (Project)           | §46.2: it tells the owner what came out of a task it finished                   |
 * | ACC-TOOLS-EP-01 | EP                    | core's names for the board's hooks are the board's                              |
 */
import assert from 'node:assert/strict'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { ACCEPTANCE_RULE as R, PERSONA_BOLD } from './constants.mjs'

const roleText = async (role) => (await importBound(PERSONA_BOLD.module))[role]
const sentencesOf = (text) => text.split(/(?<=[.!?])\s+|\n+/).map((sentence) => sentence.trim()).filter(Boolean)
/** The one line of a role text that names `tool` and matches `topic`. */
async function ruleLine(role, tool, topic) {
  const lines = (await roleText(role)).split(PERSONA_BOLD.lineBreak).filter((line) => line.includes(tool) && topic.test(line))
  assert.equal(lines.length, 1, role + ' states it in one line: ' + JSON.stringify(lines))
  return lines[0]
}
const missing = (text, patterns) => patterns.filter((pattern) => !pattern.test(text)).map(String)
/** Some sentence of `text` matches every pattern. */
const says = (text, patterns, what) => assert.ok(sentencesOf(text).some((sentence) => patterns.every((pattern) => pattern.test(sentence))), what + ': ' + text)
/** The hooks a text writes out, each as its kind and its other fields. */
const hooksIn = (text) => [...text.matchAll(/\{kind: "(\w+)"([^{}]*)\}/g)].map(([, kind, rest]) => [kind, [...rest.matchAll(/,\s*(\w+)/g)].map(([, field]) => field)])
const sorted = (rows) => [...new Set(rows.map((row) => JSON.stringify(row)))].sort()

export function registerAcceptanceCases() {
  caseTest('ACC-PERS-DT-01', R.task, 'a submission is checked by its Project manager first, and the manager or the owner accepts it', async () => {
    const line = await ruleLine(R.task, R.tools.submit, /\bawaiting_review\b/)
    assert.ok(line.includes(R.input.submit), 'the input: ' + line)
    assert.deepEqual(missing(line, [/\bmanager checks\b[^.]*\bfirst\b[^.]*\bor the owner accepts it\b/i]), [], line)
  })
  caseTest('ACC-PERS-DT-01', R.project, 'it checks every result of its tasks; its pass finishes the task, or the owner accepts it after it', async () => {
    says(await roleText(R.project), [/\bcheck\b/i, /\bevery result\b/i, /\byour pass finishes the task\b/i, /\bor the owner accepts it\b/i], 'the check')
  })
  caseTest('ACC-PERS-DT-01', R.main, 'a task submits to its manager, who checks the result; for the direct tasks of Default that is main', async () => {
    says(await roleText(R.main), [/\bsubmits\b[^.]*\bmanager\b[^.]*\bchecks\b/i, /\bDefault Project’s direct tasks\b[^.]*\bmanager is you\b/i], 'the check')
  })

  caseTest('ACC-PERS-EP-01', R.task, 'it cannot mark its task done nor approve its own submission: the manager checks it, and the manager or the owner accepts it; a send-back of either says whose words it holds', async () => {
    const text = await roleText(R.task)
    says(text, [/\bcannot mark it done\b/i, /\bcannot approve your own submission\b/i, /\bmanager checks it\b/i, /\bit or the owner accepts it\b/i], 'who closes it')
    says(text, [/\bsend-back of either\b/i, /\bwhose words\b/i, /\bsubmit again\b/i], 'a send-back')
  })
  caseTest('ACC-PERS-EP-01', R.project, 'what stays the owner\'s: it reopens no closed task and decides nothing as the owner', async () => {
    says(await roleText(R.project), [/\bcannot reopen a closed task\b/i, /\bdecide as the owner\b/i], 'what stays the owner\'s')
  })

  const waitLine = () => ruleLine(R.task, R.tools.block, /\bWait is your Project manager’s to approve\b/i)
  caseTest('ACC-PERS-EP-02', R.task, 'a wait is the manager\'s to approve; it is asked for with a reason and one hook, a time or what must be there first in its own words; it names no other task', async () => {
    const line = await waitLine()
    assert.deepEqual(missing(line, [/\btaskboard_step action "block"/, /\breason and exactly one hook\b/i, /\bin your own words\b/i, /\bnever name another task\b/i]), [], line)
    assert.deepEqual(sorted(hooksIn(await roleText(R.task))), sorted(R.hooks), 'the hooks it is told of')
  })
  caseTest('ACC-PERS-EP-03', R.task, 'after asking it ends its turn: approved, it is woken when the wait is over; refused, it is woken with the reason and goes on; only its card to the owner blocks at once', async () => {
    const line = await waitLine()
    assert.deepEqual(missing(line, [/\bend your turn\b/i, /\bapproved\b[^;.]*\bwoken when the wait is over\b/i, /\brefused\b[^;.]*\bwoken with the reason\b[^;.]*\bgo on\b/i]), [], line)
    says(line, [/\bonly a card of yours\b/i, /\buserFeedback\b/, /\bblocks at once\b/i], 'the owner\'s card')
  })
  caseTest('ACC-PERS-EP-04', R.project, 'it judges whether its task may wait, and its tool for the tasks\' sessions approves and refuses a wait, passes a result and sends it back', async () => {
    says(await roleText(R.project), [/\bjudge whether a task may wait\b/i], 'who judges')
    const line = await ruleLine(R.project, R.tools.task, /\bescalate\b/i)
    assert.deepEqual(missing(line, [/\bpass its result or send it back\b/i, /\bapprove or refuse a wait\b/i, /\banswer its requests\b/i]), [], line)
  })

  caseTest('ACC-PERS-DT-02', R.task, 'its manager answers a question or passes it up; only what no Project can decide goes to the owner and blocks the task; the answer says who decided it, and never approves a high-risk permission', async () => {
    const line = await ruleLine(R.task, R.tools.ask, /\bfirst\b[^.]*\brequirement\b/i)
    assert.ok(line.includes(R.input.ask), 'the input: ' + line)
    says(line, [/\bpasses the question up\b/i, /\bonly what no Project can decide goes to the owner and blocks your task\b/i], 'the way up')
    says(line, [/\banswer says who decided it\b/i], 'whose answer it is')
    says(await roleText(R.task), [/\bmanager’s answer never approves a high-risk permission\b/i], 'high risk')
  })
  caseTest('ACC-PERS-DT-02', R.project, 'it answers within what the owner decided, else escalates to the Project session above, level by level, the owner last; a request from below comes to it the same way; its answer is never the owner\'s and approves nothing high-risk', async () => {
    const text = await roleText(R.project)
    says(text, [/\banswer within what the owner already decided\b/i, /\bescalate\b/i, /\bProject session above\b/i, /\blevel by level\b/i, /\bowner only when none of them can decide\b/i], 'the way up')
    says(text, [/\brequest from a Project below\b[^.]*\breaches you the same way\b/i], 'from below')
    says(text, [/\bnever present it as the owner’s\b/i, /\bnever approves a high-risk request\b/i], 'whose answer it is')
  })

  caseTest('ACC-PERS-EP-05', R.task, 'it ends no turn with work left, no work session running and nothing asked, for then its manager is woken; it goes on, submits or asks', async () => {
    const text = await roleText(R.task)
    says(text, [/\bnever end a turn\b/i, /\bwork left\b/i, /\bno work session running\b/i, /\bnothing asked\b/i, /\bmanager is woken\b[^.]*\bstands still\b/i], 'standing still')
    says(text, [/\bgo on, submit, or ask\b/i], 'what it does instead')
  })
  caseTest('ACC-PERS-EP-06', R.project, 'it is woken for a result, a request and a task that stands still, and not for a wait it knows of', async () => {
    const line = (await roleText(R.project)).split(PERSONA_BOLD.lineBreak).find((item) => /\bManager-level facts\b/.test(item)) ?? ''
    says(line, [/\ba result or a request from a task\b/i, /\bone that stands still\b/i, /\bwake this Project session\b/i], 'what wakes it')
    says(line, [/\bwaits you know of\b/i, /\bdo not wake this Project session\b/i], 'what does not')
  })

  for (const role of R.roles) {
    caseTest('ACC-PERS-EP-07', role, 'the rules §46 replaced are gone: a task that blocks itself on a time or a task, a review only the owner sees, and the board\'s reminders to a task session', async () => {
      const text = await roleText(role)
      assert.deepEqual(R.gone.filter((pattern) => pattern.test(text)).map(String), [])
    })
  }
  for (const role of R.roles) {
    caseTest('ACC-PERS-EP-08', role, 'wherever it says that the owner accepts a result, it names the Project manager as the other who may', async () => {
      const ownerOnly = sentencesOf(await roleText(role)).filter((sentence) => R.ownerAccepts.test(sentence) && !R.managerOrOwner.test(sentence))
      assert.deepEqual(ownerOnly, [])
    })
  }
  caseTest('ACC-PERS-EP-09', R.project, 'it tells the owner, with its message tool, what came out of a task it finished', async () => {
    await ruleLine(R.project, R.tools.tell, /\bwhat came out of a task you finished\b/i)
  })
  caseTest('ACC-TOOLS-EP-01', undefined, 'core restates the hook kinds its role texts use as the board has them', async () => {
    const { BOARD_HOOK } = await importBound(R.boardTools)
    assert.deepEqual({ ...BOARD_HOOK }, R.hookNames)
  })
}
