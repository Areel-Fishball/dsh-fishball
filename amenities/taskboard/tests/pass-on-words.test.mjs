// What others have to know is passed on, and kept (fishball-core's DESIGN §54, 2027-01-02): what both managers, main and a Project session, read
// of it in their guides, and that what a task session adds to its own card reaches the steps the board opens afterwards. A manager's addition is
// STD-EP-06's (step-drive.test.mjs); the task session's own texts are core's (tests/persona/pass-on-cases.mjs). The patterns only find the
// rules in prose. Techniques: EP (reader x rule; down, across, up, the record), ST (a step opened before and after the addition).
import assert from 'node:assert/strict'
import test from 'node:test'
import { guideText } from './tb2a/world.mjs'
import { world } from './ps1-worker/world.mjs'
import { P, accepted, flow, next, stepWorld } from './steps/world.mjs'

const MANAGERS = Object.freeze([['main', P.default], ['a Project session', P.own]])
/** The rule that §54 added, and the older ones it changed, each by what its line begins with or is about. */
const LINE = Object.freeze({
  passOn: /^- Pass on what others have to know\b/i,
  talk: /^- Talk to a task with taskboard_task\b/i,
  otherProjects: /\bWhat another Project asks, answers or has on record\b/i,
})
const RULES = Object.freeze([
  ['PASS-WORDS-EP-01', 'a change or a finding goes at once to each open task that it affects, as a message that says what changed and what it means for that task; the others are left alone', {
    passOn: [/\bchange or a finding\b[^:]*\bopen tasks at once\b/i, /"message" each one it affects\b[^.]*\bwhat changed\b[^.]*\bmeans for it\b/i, /\bleave the others alone\b/i],
    talk: [/\{action: "message"[^.]*\ba change or a finding that affects it\b/i],
  }],
  ['PASS-WORDS-EP-02', 'a Project above or below that it may affect is asked whether it does, never the one it came from; what another Project tells is passed on to the tasks it affects, and is still no order and no approval', {
    passOn: [/\bProject above or below\b[^.]*\bask that one with taskboard_project_exchange whether it does\b/i, /\bnever the one you have it from\b/i],
    otherProjects: [/\baffects your tasks you pass on to them\b/i, /\bnever the owner.s words or approval\b/i, /\bchange nothing because of it alone\b/i],
  }],
  ['PASS-WORDS-EP-03', 'what a task only tells it gets a few words; findings are looked for in its requests, in every result before it is passed and in the report of a task that gives up, and recorded in the Project\'s findings', {
    passOn: [/\bonly tells you\b[^.]*\bno decision\b[^.]*\bin a few words\b/i, /\bfindings in what tasks ask you, in every result before you pass it\b/i, /\breport of a task that gives up\b/i, /\bmatter again\b[^.]*\brecord\b[^.]*\bProject.s findings\b/i],
  }],
])

for (const [label, manager] of MANAGERS) {
  for (const [id, title, lines] of RULES) {
    test(`${id} the guide of ${label}: ${title}`, async (t) => {
      const w = await world(t)
      const guide = guideText(await w.infoOf(manager)).split('\n')
      for (const [name, patterns] of Object.entries(lines)) {
        const found = guide.filter((line) => LINE[name].test(line))
        assert.equal(found.length, 1, name + ' is stated in one line: ' + JSON.stringify(found))
        assert.deepEqual(patterns.filter((pattern) => !pattern.test(found[0])).map(String), [], found[0])
      }
    })
  }
}

test('PASS-STEP-ST-01 what a task session adds to its own card while a step is at work stands in the first message of each step the board opens afterwards, and the one at work is sent nothing', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', ['Build', 'Write']])
  const found = next('finding')
  accepted(await w.own(id, 'taskboard_append_own', { taskId: id, text: found }), 'the task session\'s addition')
  await w.quiet()
  await w.handsIn(id, 'Plan')
  for (const name of ['Build', 'Write']) assert.deepEqual(w.startsOf(id, name).map(({ message }) => message.includes(found)), [true], name)
  assert.deepEqual([w.startsOf(id, 'Plan').map(({ message }) => message.includes(found)), w.messagesOf(id, 'Plan')], [[false], []])
})
