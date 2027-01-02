// TBRS: how a task gets staffed, in the board's own words (PS1-WORKER, the owner, 2026-12-22): a task's own session is its
// engineering lead, the only role that starts and directs work sessions; its manager (main for Default Project, a Project
// session for its own) starts that session with taskboard_task {action "start"} and never starts or prompts a work session.
// A work session stays with the task that started it: no manager has a tool to attach or detach one. Every text that says how to
// staff work says so: the prompt guide, the tools' descriptions, the refusal hints that name staffing, and the wake options.
// Black box: the expected call and the retired wordings are written out here; the subjects are the guide section
// registerPrompt registers, the tools createTools / projectEntries define, the TRANSITION_HINT / REMOVED_STATUS_HINT a
// refusal carries and the entries wakeEntry renders.
// Updated, DESIGN §53: the board itself opens the sessions of a procedure's steps, so no text has a step staffed; a manager is
// woken only for a step that the board handed over to a task without a session of its own, which its start gives it.
// EP: one wake entry per unit kind that offers staffing (task unattended / unlocked / watching; a step handed over for each
// reason there is / unlocked); each names the task session's start, and none of the retired wordings, anywhere.
import assert from 'node:assert/strict'
import { WORK_BRIEF } from './work-brief.mjs'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { addTasks } from '../src/board.js'
import { REMOVED_STATUS_HINT, TRANSITION_CODE, TRANSITION_HINT } from '../src/constants/transitions.js'
import { currentSteps } from '../src/procedures.js'
import { registerPrompt } from '../src/prompt.js'
import { emptyDoc } from '../src/store.js'
import { dueUnits, wakeEntry } from '../src/wake.js'
import { saveWatch } from '../src/watches.js'
import { START, WATCH, addArmedWatching, ids } from './unit/scheduler.mjs'

// tools.js and project-entries.js read DSH's defineTool, so they are imported bound to the current DSH.
const { createTools } = await importBound(path.join(import.meta.dirname, '..', 'src', 'tools.js'))
const { projectEntries } = await importBound(path.join(import.meta.dirname, '..', 'src', 'project-entries.js'))

/** What a manager calls to staff a task. */
const LEAD = 'taskboard_task {action: "start", taskId}'
/** The wake option that staffs each unit, by its label. */
const OPTION = Object.freeze({
  attach: 'Not finished → ', resume: 'Resume the work → ', react: 'React now → ', step: 'Let its own session decide → ',
})
/** Why the board hands a step over (contract §9, `step.drive.handed.why`). */
const HANDED = Object.freeze(['place', 'not-done', 'line', 'cut', 'failed', 'stopped', 'gone', 'judge', 'backs'])
/** The retired wordings: every name of the removed tools, and what sent a manager to staff a task itself. */
const RETIRED = Object.freeze([
  'taskboard_attach', 'taskboard_detach',
  'Attach a new session to each step',
  'until you attach to a first-stage step',
  'then attach a new session',
  'attach a session to this task and make it run',
  '(attach a session)',
  // PS1-WORKER: the wordings that had a manager start, brief or prompt a work session.
  'watchdog_session_start', 'start a new session', 'Start a new session', 'the start attaches it', 'or prompt an attached one', 'prompt its session', 'prompt its attached session',
  // DESIGN §53: the wordings that had a model staff a procedure's step.
  'Needs a session', 'staff it (', 'Staff it', 'staffs its steps', 'staffing a first-stage step', 'stepId for a procedure step',
])
const json = (value) => JSON.stringify(value)
const assertNoRetired = (text, label) => assert.deepEqual(RETIRED.filter((old) => text.includes(old)), [], label + ' keeps a retired wording: ' + text)

/** The guide section as registerPrompt registers it (a fake prompt registry; no context is assembled). */
function guide(taskSessions) {
  const sections = []
  const agentCtx = {
    systemPrompt: { section: ({ text }) => sections.push(text), context: () => {}, getSectionOrder: () => 0 },
    on: () => {}, logger: () => ({ warn: () => {} }),
  }
  registerPrompt(agentCtx, { session: { snapshotEvents: () => [] } }, { read: () => emptyDoc() }, taskSessions)
  assert.equal(sections.length, 1, 'one guide section')
  return sections[0]
}

test('TBRS-EP-01: the guide has a task staffed by its task session (taskboard_task start), and says only that session starts work sessions and the reader has no tool to', () => {
  for (const taskSessions of [true, false]) {
    const text = guide(taskSessions)
    const line = text.split('\n').find((l) => l.includes(LEAD) && /\bonly it starts\b/.test(l))
    assert.ok(line, 'one guide line carries the rule: ' + text)
    assert.match(line, /\bonly it starts\b[^.]*\bwork sessions\b/, line)
    assert.match(line, /\bno tool to start\b[^.]*\bwork session\b/, line)
    assertNoRetired(text, 'the guide')
  }
})

test('TBRS-EP-02: no manager tool attaches or detaches a session, and no description or argument of one names such a tool', () => {
  // TB2a: main's coordinator tools are createTools; the own-Project manager tools (add/update/...) come from projectEntries pinned to Default.
  const defs = [
    ...createTools({ service: {}, isManager: () => true, notManager: {} }),
    ...projectEntries({ service: {}, agent: {}, identity: { role: 'main', sessionId: 'fbtest-main' }, ownerWords: () => [] }),
  ]
  const add = defs.find((def) => def.name === 'taskboard_add')
  assert.ok(json(add?.parameters).includes('a procedure ID available to your Project'), 'taskboard_add\'s tasks field: ' + json(add?.parameters))
  for (const def of defs) assertNoRetired(json([def.name, def.description, def.parameters]), def.name)
})

test('TBRS-DT-01: each refusal hint that names staffing names the task session\'s start; every hint is free of the retired wording', () => {
  const cases = [
    [TRANSITION_CODE.initialRequired, TRANSITION_HINT[TRANSITION_CODE.initialRequired], 'Create a task in_progress only when you staff it in this turn'],
    [TRANSITION_CODE.initialNotAllowed, TRANSITION_HINT[TRANSITION_CODE.initialNotAllowed], 'Create a task in_progress only when you staff it in this turn'],
    ['todo', REMOVED_STATUS_HINT.todo, 'Create a task in_progress only when you staff it in this turn'],
    [TRANSITION_CODE.inProgressViaRunning, TRANSITION_HINT[TRANSITION_CODE.inProgressViaRunning], 'Nobody sets in_progress by hand'],
    [TRANSITION_CODE.procedureIncomplete, TRANSITION_HINT[TRANSITION_CODE.procedureIncomplete], 'The board runs the steps'],
  ]
  for (const [code, hint, start] of cases) assert.ok(String(hint).includes(start) && String(hint).includes(LEAD), code + ': ' + hint)
  for (const [code, hint] of [...Object.entries(TRANSITION_HINT), ...Object.entries(REMOVED_STATUS_HINT)]) assertNoRetired(hint, code)
})

/** Board fixtures (test data) built with the board's own operations, no session anywhere. */
const TIME_BLOCK = Object.freeze({ reason: 'fbtest wait', hook: { kind: 'time', at: START + 60_000 } })
const unlocked = (unit) => ({ ...unit, status: 'blocked', block: { ...TIME_BLOCK, unlockedAt: START, resolution: { kind: 'time' } } })
function board() {
  const newId = ids()
  const added = addTasks(emptyDoc(), { tasks: [
    { ...WORK_BRIEF, title: 'fbtest unattended', status: 'in_progress' },
    { ...WORK_BRIEF, title: 'fbtest waits', status: 'blocked', block: TIME_BLOCK },
    { ...WORK_BRIEF, title: 'fbtest procedure', status: 'in_progress', procedure: { name: 'fbtest proc', stages: [{ steps: [{ name: 'A' }] }] } },
  ] }, START, newId)
  const saved = saveWatch(added.doc, WATCH, { at: START, newId })
  const watched = addArmedWatching(saved.doc, { title: 'fbtest watcher' }, saved.hook, START, newId)
  const byId = (id) => watched.doc.tasks.find((task) => task.id === id)
  const [work, waiting, procedure] = added.created.map(({ id }) => byId(id))
  return { work, waiting, procedure, step: currentSteps(procedure.procedure)[0], watcher: byId(watched.task.id) }
}

test('TBRS-EP-03: every wake entry that offers staffing offers the start of its task session, on that option; a step that the board did not hand over wakes nobody', () => {
  const b = board()
  const entry = (task, step) => wakeEntry({ task, sessions: [], ...(step ? { step } : {}) })
  const handed = (why) => ({ ...b.step, drive: { handed: { why, at: START } } })
  const due = (step) => dueUnits({ task: { ...b.procedure, procedure: { ...b.procedure.procedure, stages: [{ steps: [step] }] } }, sessions: [] })
  assert.deepEqual([due(b.step), due(handed('place')).map(({ id }) => id)], [[], [b.step.id]], 'the board opens a step itself')
  const cases = [
    ['an unattended in_progress task', entry(b.work), [OPTION.attach]],
    ['an unlocked blocked task', entry(unlocked(b.waiting)), [OPTION.resume]],
    ['a watching task with no session', entry(b.watcher), [OPTION.react]],
    ...HANDED.map((why) => ['a step handed over, ' + why, entry(b.procedure, handed(why)), [OPTION.step]]),
    ['an unlocked step', entry(b.procedure, unlocked(b.step)), [OPTION.step]],
  ]
  for (const [label, text, options] of cases) {
    for (const option of options) assert.ok(text.split('\n').some((line) => line.includes(option) && line.includes(LEAD)), label + ' offers ' + json(option) + ' with ' + LEAD + ': ' + text)
    assertNoRetired(text, label)
  }
})
