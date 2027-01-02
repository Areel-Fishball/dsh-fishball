/**
 * A question that needs research is work for a task's session, not for its manager (the owner, 2027-01-02), in the three role texts. The patterns
 * only find the rule in prose.
 *
 * | id                  | technique              | requirement                                                                                  |
 * |---------------------|------------------------|----------------------------------------------------------------------------------------------|
 * | RESEARCH-PERS-EP-01 | EP (main, Project)     | a task of its own whose deliverable is the answer; the manager neither works it out nor guesses |
 * | RESEARCH-PERS-EP-02 | EP (invalid: one look) | what one look settles the manager answers itself                                             |
 * | RESEARCH-PERS-EP-03 | EP (same rule)         | both managers have the same one line                                                         |
 * | RESEARCH-PERS-EP-04 | EP (invalid: Task)     | the task session is not given the rule: it does the research                                 |
 */
import assert from 'node:assert/strict'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { PERSONA_BOLD, RESEARCH as R } from './constants.mjs'

const linesOf = async (role) => (await importBound(PERSONA_BOLD.module))[role].split(PERSONA_BOLD.lineBreak).filter((line) => R.topic.test(line))
const missing = (text, patterns) => patterns.filter((pattern) => !pattern.test(text)).map(String)
async function ruleOf(role) {
  const lines = await linesOf(role)
  assert.equal(lines.length, 1, role + ' states it in one line: ' + JSON.stringify(lines))
  return lines[0]
}

export function registerResearchCases() {
  for (const role of R.managers) {
    caseTest('RESEARCH-PERS-EP-01', role, 'a question that can only be answered by looking into it is made a task whose deliverable is the answer, not worked out or guessed', async () => {
      const line = await ruleOf(role)
      assert.deepEqual(missing(line, [/\btask of its own\b/i, /\bdo not work it out yourself\b/i, /\bdo not guess\b/i, /\bcreate a task whose deliverable is the answer\b/i]), [], line)
    })
    caseTest('RESEARCH-PERS-EP-02', role, 'what one look settles it answers itself', async () => {
      const line = await ruleOf(role)
      assert.deepEqual(missing(line, [/\bone look\b[^.]*\bsettles\b[^.]*\banswer yourself\b/i]), [], line)
    })
  }
  caseTest('RESEARCH-PERS-EP-03', 'both managers', 'the two have the same rule, word for word', async () => {
    const [main, project] = await Promise.all(R.managers.map(ruleOf))
    assert.equal(project, main)
  })
  caseTest('RESEARCH-PERS-EP-04', R.task, 'the task session is not given the managers\' rule', async () => {
    const rule = await ruleOf(R.managers[0])
    const text = (await importBound(PERSONA_BOLD.module))[R.task]
    assert.deepEqual([text.includes(rule), R.topic.test(text)], [false, false])
  })
}
