/**
 * What others have to know is passed on, and kept (DESIGN §54, 2027-01-02), in the texts core gives a session: the Task's role text, what main and
 * a Project session (WRITER_TEXT) and a task session (READER_TEXT) are told of presets, and the note below a work session's first message.
 * The managers' rules are the board's own (taskboard tests/pass-on-words.test.mjs). That the record reaches a session through the list of
 * presets is behaviour: ../presets-reach.test.mjs, PRE-FIND-*. The patterns only find §54's rules in prose.
 *
 * | id              | technique                | requirement                                                                                          |
 * |-----------------|--------------------------|------------------------------------------------------------------------------------------------------|
 * | PASS-PERS-EP-01 | EP (down: at work)       | §54.1: a task session tells its work sessions at work that are affected, at once, and no others       |
 * | PASS-PERS-EP-02 | EP (down: later steps)   | §54.1, §53.1: what later steps have to know goes on the card with taskboard_append_own                |
 * | PASS-PERS-EP-03 | EP (up: a work session)  | §54.2: the note asks for findings in the last reply, and for nothing when there are none              |
 * | PASS-PERS-DT-01 | DT (later x already now) | §54.2: what matters again is in the latest report before the task ends; what affects others now goes to the manager as a request |
 * | PASS-PERS-EP-04 | EP (the record, writer)  | §54.3, §51.3: one preset findings-<word> for work, its own name, read before a brief, mended; the owner need not be told |
 * | PASS-PERS-EP-05 | EP (invalid: content)    | §54.3: a finding is a fact judged true: never an order, a permission or progress                      |
 * | PASS-PERS-EP-06 | EP (the record, reader)  | §54.3: a task session reads the record before it starts sessions or places steps, passes on what concerns them, and starts none with it |
 */
import assert from 'node:assert/strict'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { TASK } from '../../src/bridge/constants.js'
import { READER_TEXT, WRITER_TEXT } from '../../src/presets/constants.js'
import { PASS_ON as R, PERSONA_BOLD } from './constants.mjs'

const roleText = async () => (await importBound(PERSONA_BOLD.module))[R.task]
const missing = (text, patterns) => patterns.filter((pattern) => !pattern.test(text)).map(String)
/** The one line of `text` that matches `topic`. */
function ruleLine(text, topic) {
  const lines = text.split(PERSONA_BOLD.lineBreak).filter((line) => topic.test(line))
  assert.equal(lines.length, 1, 'stated in one line: ' + JSON.stringify(lines))
  return lines[0]
}
/** Every pattern stands in the line of `text` about `topic`. */
function states(text, topic, patterns) {
  const line = ruleLine(text, topic)
  assert.deepEqual(missing(line, patterns), [], line)
}
const RECORD = /\bfindings-/

export function registerPassOnCases() {
  caseTest('PASS-PERS-EP-01', R.task, 'a change or a finding goes at once to the work sessions at work that it affects, and to no others', async () => {
    states(await roleText(), /\baffects sessions already at work\b/i, [/\bchange\b[^.]*\bfinding\b[^.]*\baffects sessions already at work\b[^.]*\btell\b[^.]*\bat once\b/i, /\baffects sessions already at work\b[^.]*\bno others\b/i])
  })
  caseTest('PASS-PERS-EP-02', R.task, 'what later steps have to know it adds to its card with ' + R.append + ', and is told that each step is given it', async () => {
    states(await roleText(), /\blater steps\b[^.]*\bhave to know\b/i, [/\blater steps\b[^.]*\btaskboard_append_own\b/i, /\beach step is given it\b/i])
  })
  caseTest('PASS-PERS-EP-03', 'the note', 'a work session says in its last reply what others have to know: a trap and the way round it, a change that affects other work; nothing when there is none', () => {
    assert.deepEqual(missing(TASK.text.worktreeNote, [/\blast reply\b[^.]*\bfound out\b[^.]*\bothers\b[^.]*\bhave to know\b/i, /\btrap\b[^.]*\bway round\b/i, /\bchange that affects other work\b/i, /\bleave it out\b[^.]*\bnothing\b/i]), [])
  })
  caseTest('PASS-PERS-DT-01', R.task, 'what will matter again stands in its latest report, complete before it submits or gives up', async () => {
    states(await roleText(), /\bmatter again\b/i, [/\bwork sessions tell you\b[^.]*\btrap\b/i, /\bmatter again\b[^:]*\blatest report\b[^:]*\btaskboard_report_own\b/i, /\bbefore you submit or give up\b/i])
  })
  caseTest('PASS-PERS-DT-01', R.task, 'a report wakes nobody, so what affects another task already now goes to its manager at once with ' + R.ask + ', as needing no decision', async () => {
    states(await roleText(), /\baffects another task\b/i, [/\breport wakes nobody\b/i, /\baffects another task already now\b[^.]*\bat once\b[^.]*\btaskboard_ask_project\b[^.]*\bno decision\b/i])
  })
  caseTest('PASS-PERS-EP-04', 'WRITER_TEXT', 'the findings are one preset for work, named findings- and a word for the Project so that none above is hidden; read before a brief and passed on in it, mended when wrong or over; the owner need not be told', () => {
    states(WRITER_TEXT, RECORD, [/\bOne preset for "work"[^:]*\bfindings\b/i, /\bword for this Project\b[^.]*\bhides none from above\b/i, /\bRead yours and those from above before you brief a task\b[^.]*\bbackground\b/i,
      /\b(?:Correct|remove)\b[^.]*\bwrong or over\b/i, /\bowner need not be told\b/i])
  })
  caseTest('PASS-PERS-EP-05', 'WRITER_TEXT', 'a finding is a fact it judges true, in a line or two: never an order or a permission; progress is never written, and a standing approval neither', () => {
    states(WRITER_TEXT, RECORD, [/\bline or two\b/i, /\bfact you judge true\b[^.]*\bnever\b[^.]*\border\b[^.]*\bpermission\b/i])
    states(WRITER_TEXT, /^- Never write:/, [/\bprogress\b/i, /\bfacts the board already holds, findings apart\b/i, /\bany permission or standing approval\b/i])
  })
  caseTest('PASS-PERS-EP-06', 'READER_TEXT', 'the findings are no kind of work to start a session with; it reads them before it starts work sessions or says where its steps run, and tells what concerns them to the sessions concerned', () => {
    states(READER_TEXT, RECORD, [/\bno kind of work to start\b/i, /\bRead them before you start work sessions or say where your steps run\b/i, /\btell it to the sessions it concerns\b/i])
  })
}
