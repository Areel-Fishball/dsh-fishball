// What a Project session's taskboard_project create may not do (owner, 2027-01-01, DESIGN §49; it replaces the rule of
// 2026-12-23 that only main creates Projects), written by the test subagent from the requirement only. Its create opens a
// sub-Project directly under its own Project: the parent and every other key not listed are invalid-input, a bad value names
// its field, a call nobody asked for and without tasks is project-needs-tasks with a hint, and each refusal has no effect at
// all. Any action but create and archive is project-not-allowed (archive: project-reclaim.test.mjs); another Agent's call is
// project-not-owned. A task session has no such tool. What an opening does: project-sub-open.test.mjs.
// Main creates child Projects too, and a Project session may still move its own task into one. The guide, the tool and the
// hint say when one may be opened and what to do instead.
// Main's own creates are tb2a-main-create.test.mjs; the service's caller check is ps1/ps1-create-caller.test.mjs.
// Level: the real board row over tb2a/world.mjs's fake core and host. Techniques: EP and error guessing over the forced
// attempts (names, parents, malformed arguments, turns, call ids), concurrency, state transitions (set up again, core
// reloaded, row reopened), EP of callers and actions, wording by meaning (one sentence states one meaning).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, clone, guideText, indexWorld, json, makeDoc, pid, projectRecord, taskRecord, tid } from './tb2a/world.mjs'

const C = TB2A.code
const T = TB2A.tool
const ROOT = pid(1)
const OWN = pid(2)
const SIB = pid(3)
const CHILD = pid(4)
const NAME = Object.freeze({ child: 'fbtest PWC Child', fresh: 'fbtest PWC new child' })
const TASK = Object.freeze({ own: tid(1), own2: tid(2), child: tid(4), sib: tid(5), def: tid(6) })
const BRIEF = Object.freeze({ goal: 'fbtest PW goal', criteria: 'fbtest PW criteria', background: 'fbtest PW background' })
const OWNER_WORDS = Object.freeze([{ type: 'text', text: 'fbtest PW: open the sub-Projects yourself' }])
/** The owner's turn, and a later one the board woke (no owner words). */
const TURN = Object.freeze({ owner: 7, wake: 8 })
const CONCURRENT_CALLS = 20

/** A Project whose start is settled, so no recovery of the row's own runs beside a case. */
function settled(id, name, parent) {
  const record = projectRecord({ id, name, parent })
  return { ...record, projectHandoff: { ...record.projectHandoff, state: TB2A.session.handoff.admitted } }
}
function fixtureDoc() {
  return makeDoc({
    projects: [settled(ROOT, 'fbtest PWC Root'), settled(OWN, 'fbtest PWC Own', ROOT), settled(SIB, 'fbtest PWC Sibling', ROOT), settled(CHILD, NAME.child, OWN)],
    tasks: [
      taskRecord({ id: TASK.own, projectId: OWN, taskSessionId: 'session-fishball-task-fbtest-pwc-own', generation: 3 }),
      taskRecord({ id: TASK.own2, projectId: OWN }),
      taskRecord({ id: TASK.child, projectId: CHILD }), taskRecord({ id: TASK.sib, projectId: SIB }),
      taskRecord({ id: TASK.def, projectId: TB2A.defaultProjectId }),
    ],
  })
}
const refusal = (out, code) => {
  assert.equal(out?.ok, false, 'refused: ' + json(out))
  assert.equal(out.code, code, 'code: ' + json(out))
  return out
}
/** The answer to a create nobody asked for, without tasks: the code, how many it needs and has, a hint, and no Project. */
function needsTasks(out, label) {
  assert.deepEqual([label, out?.ok, out?.code, out?.needed, out?.count], [label, false, C.projectNeedsTasks, 2, 0], json(out))
  assert.ok(typeof out.hint === 'string' && out.hint.trim() !== '', label + ': a hint: ' + json(out))
  assert.equal(out.project, undefined, label + ': names no Project: ' + json(out))
  return out
}
/** Everything a create could touch: the board (Projects, briefs, revision), its writes, core's reserve and ensure. */
const effects = (w) => ({ doc: clone(w.doc()), writes: w.writes().length, reserve: w.projectCalls.reserve.length, ensure: w.projectCalls.ensure.length })
async function withoutEffect(w, label, run) {
  const before = effects(w)
  const out = await run()
  assert.deepEqual(effects(w), before, label + ': no effect')
  return out
}
/** A Project session's create; main's names a parent. */
const createArgs = (more = {}) => {
  const args = { action: 'create', name: NAME.fresh, ...BRIEF, ...more }
  for (const key of Object.keys(args)) if (args[key] === undefined) delete args[key]
  return args
}
let calls = 0
const callId = (label) => 'call-pwc-' + label + '-' + ++calls
async function world(t, config) {
  const w = await indexWorld(t, { doc: fixtureDoc(), ...(config ? { config } : {}) })
  return { w, info: await w.projectInfo(OWN) }
}
/** One create nobody asked for by a Project session without tasks: refused, without effect. */
const forced = (w, info, label, args = createArgs(), opts = {}) => withoutEffect(w, label, async () => needsTasks(await w.callProject(info, T.project, args, { callId: callId('forced'), turn: TURN.wake, ...opts }), label))

const PARENT = 'parent_project_id'
/** label, the create's arguments, the code and the field. All in a turn with the owner's words, where a valid one opens it. */
const ATTEMPTS = Object.freeze([
  // The parent is always its own Project: naming one, whichever, is no way to another place.
  ...[['its own Project', OWN], ['Default', TB2A.defaultProjectId], ['its own child', CHILD], ['a sibling', SIB], ['its parent', ROOT], ['null', null], ['an unknown Project', pid(997)], ['a stringified id', json(OWN)]]
    .map(([label, parent]) => ['naming ' + label + ' as the parent', createArgs({ [PARENT]: parent }), C.invalidInput, PARENT]),
  ['with an undeclared argument', createArgs({ fbtest_extra: 'x' }), C.invalidInput, 'fbtest_extra'],
  ['claiming main\'s role', createArgs({ role: 'main' }), C.invalidInput, 'role'],
  ['claiming main\'s session', createArgs({ sessionId: 'session-tb2a-main' }), C.invalidInput, 'sessionId'],
  ['claiming main\'s scope', createArgs({ scope: { role: 'main', projectId: TB2A.defaultProjectId } }), C.invalidInput, 'scope'],
  ['with the name of an existing child', createArgs({ name: NAME.child }), C.projectNameTaken, 'name'],
  ['without a goal', createArgs({ goal: undefined }), C.invalidInput, 'goal'],
  ['with blank criteria', createArgs({ criteria: ' \t\n' }), C.invalidInput, 'criteria'],
  ['with a number as background', createArgs({ background: 42 }), C.invalidInput, 'background'],
  ['with an invalid name', createArgs({ name: 'a/b' }), C.invalidInput, 'name'],
  ['with an object as name', createArgs({ name: { text: NAME.fresh } }), C.invalidInput, 'name'],
  ['with an unknown icon', createArgs({ icon: 'fbtest-no-icon' }), C.invalidInput, 'icon'],
  ['with the action alone', { action: 'create' }, C.invalidInput, undefined],
])
for (const [label, args, code, field] of ATTEMPTS) {
  test('TB2A-PROJ-CREATE-EP-01 a Project session\'s create ' + label + ', asked by the owner, is refused ' + code + ' without effect', async (t) => {
    const { w, info } = await world(t)
    await withoutEffect(w, label, async () => {
      const out = refusal(await w.callProject(info, T.project, args, { callId: callId('attempt'), turn: TURN.owner, ownerWords: OWNER_WORDS }), code)
      if (field !== undefined) assert.equal(out.field, field, json(out))
      assert.equal(out.project, undefined, 'names no Project: ' + json(out))
    })
  })
}
// DSH's own tool wrapper refuses arguments that are no object before the board sees them, so the code is not the board's.
test('TB2A-PROJ-CREATE-EP-05 a Project session\'s create whose whole arguments are one JSON string is refused without effect', async (t) => {
  const { w, info } = await world(t)
  await withoutEffect(w, 'stringified arguments', async () => assert.equal((await w.callProject(info, T.project, json(createArgs()), { callId: callId('string') }))?.ok, false))
})
test('TB2A-PROJ-CREATE-EP-02 in a turn the board woke and without tasks: many concurrent creates with different names and call ids, and one call id repeated, are each refused project-needs-tasks without effect', async (t) => {
  const { w, info } = await world(t)
  await withoutEffect(w, 'concurrent', async () => {
    const outs = await Promise.all(Array.from({ length: CONCURRENT_CALLS }, (_, n) => w.callProject(info, T.project, createArgs({ name: NAME.fresh + ' ' + n }), { callId: callId('concurrent'), turn: TURN.wake })))
    for (const [n, out] of outs.entries()) needsTasks(out, 'call ' + n)
  })
  const same = { callId: callId('repeated') }
  for (const time of ['first', 'second', 'third']) await forced(w, info, time + ' call of one id', createArgs(), same)
})
test('TB2A-PROJ-CREATE-ST-01 the refusal of a create nobody asked for holds for a tool kept from an earlier setup, after core reloads, and after a restart over the same data', async (t) => {
  const { w, info } = await world(t)
  const again = await w.projectInfo(OWN)
  await forced(w, info, 'the tool of the earlier setup', createArgs())
  await forced(w, again, 'the tool of the later setup', createArgs())
  w.removeCore()
  w.reloadCore()
  await forced(w, info, 'the kept tool after core reloaded', createArgs())
  const reopened = await indexWorld(t, { doc: w.doc() })
  await forced(reopened, await reopened.projectInfo(OWN), 'after a restart', createArgs())
})

/** Actions that are neither create nor archive, however near they look; undefined: none. */
const OTHER_ACTIONS = Object.freeze(['start', 'rename', 'list', 'delete', 'Create', ' create', '"create"', ['create'], null, undefined, 'fbtest-make', 'Start', ' delete', ['list']])
test('TB2A-PROJ-CREATE-EP-03 actions: start, rename, list, delete and whatever else is not create or archive are project-not-allowed, also with complete create arguments and the owner\'s words; no effect', async (t) => {
  const { w, info } = await world(t)
  for (const args of [{ action: 'start', id: CHILD }, { action: 'rename', id: CHILD, name: 'fbtest renamed' }, { action: 'delete', id: CHILD }, ...OTHER_ACTIONS.flatMap((action) => [action === undefined ? {} : { action }, createArgs({ action })])]) {
    await withoutEffect(w, json(args), async () => refusal(await w.callProject(info, T.project, args, { callId: callId('action'), turn: TURN.owner, ownerWords: OWNER_WORDS }), C.projectNotAllowed))
  }
})
test('TB2A-PROJ-CREATE-EP-04 caller: the Project\'s tool run by another Agent (main\'s, another Project\'s, a stranger) is project-not-owned; no effect', async (t) => {
  const { w, info } = await world(t)
  const stranger = { id: 'fbtest-stranger', session: { id: 'fbtest-stranger', inheritedEventCount: 0, snapshotEvents: () => [], readEvents: async () => [] } }
  for (const [label, agent] of [['main', w.mainAgent], ['sibling Project', (await w.projectInfo(SIB)).agent], ['stranger', stranger]]) {
    await withoutEffect(w, label, async () => refusal(await w.callProject(info, T.project, createArgs(), { agent, callId: callId('caller') }), C.projectNotOwned))
  }
})

test('TB2A-PROJ-CREATE-ST-03 move in: once main created a child under it, a Project session moves its own direct task there (session binding, brief and generation unchanged; the destination manager notified); the child\'s manager then owns it; Default\'s and another Project\'s tasks stay out of reach', async (t) => {
  const { w, info } = await world(t)
  const made = await w.callMain(T.project, createArgs({ [PARENT]: OWN }), { callId: callId('move-child') })
  assert.equal(made?.ok, true, json(made))
  const childId = made.project.id
  const before = w.doc().tasks.find((x) => x.id === TASK.own)
  const factsBefore = w.queueCalls.enqueueForProject.length
  const moved = await w.callProject(info, T.update, { id: TASK.own, project_id: childId }, { callId: callId('move') })
  assert.equal(moved?.ok, true, 'move into the new child: ' + json(moved))
  const after = w.doc().tasks.find((x) => x.id === TASK.own)
  assert.equal(after.project_id, childId)
  for (const key of ['taskSessionId', 'generation', 'goal', 'criteria', 'background', 'ownerWords', 'title']) assert.deepEqual(after[key], before[key], key + ' unchanged by the move')
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.ok(w.queueCalls.enqueueForProject.slice(factsBefore).some((c) => c.projectId === childId), 'the destination manager is notified: ' + json(w.queueCalls.enqueueForProject.slice(factsBefore)))
  refusal(await w.callProject(info, T.update, { id: TASK.own, title: 'fbtest PWC old manager' }, { callId: callId('old') }), C.taskNotInProject)
  const child = await w.projectInfo(childId)
  assert.equal((await w.callProject(child, T.update, { id: TASK.own, title: 'fbtest PWC new manager' }, { callId: callId('new') }))?.ok, true, 'the child manager writes it')
  for (const id of [TASK.def, TASK.sib, TASK.child]) {
    const snap = json(w.doc())
    refusal(await w.callProject(info, T.update, { id, project_id: childId }, { callId: callId('foreign-' + id) }), C.taskNotInProject)
    assert.equal(json(w.doc()), snap, id + ': nothing moved')
  }
})

test('TB2A-TASK-CREATE-EP-01 a task session has no taskboard_project, and none of its entries creates a Project when called with create arguments', async (t) => {
  const { w } = await world(t)
  const agent = { id: 'session-fishball-task-fbtest-pwc-own', session: { id: 'session-fishball-task-fbtest-pwc-own', inheritedEventCount: 0, snapshotEvents: () => [], readEvents: async () => [] } }
  const [setup] = w.state.taskSetups
  const task = await w.runSetup(setup, agent, { role: 'task', sessionId: agent.id, taskId: TASK.own })
  assert.ok(task.tools.size > 0, 'precondition: the task role is set up')
  assert.equal(task.tools.has(T.project), false, 'no taskboard_project')
  const projects = clone(w.doc().projects)
  for (const name of task.tools.keys()) {
    await w.callProject(task, name, createArgs(), { callId: callId('task'), turn: TURN.owner, ownerWords: OWNER_WORDS })
    assert.deepEqual(w.doc().projects, projects, name + ' created or changed a Project')
  }
  assert.equal(w.projectCalls.reserve.length, 0, 'no Project session reserved')
})

// ------------------------------------------------------------------------------------------------ wording, by meaning
const sentencesOf = (text) => String(text).replace(/[\u2018\u2019]/g, "'").split(/(?<=[.!?])\s+|\n+/).filter((part) => part.trim() !== '')
const THE_OWNER = /\b(?:owner|user)\b/i
/** A meaning: the patterns one sentence satisfies together. */
const MEANING = Object.freeze({
  atOnceWhenAsked: [THE_OWNER, /\basks?\b/i, /\bsub-Project\b/, /\bat once\b/i],
  alone: [/\b(?:by|on) your(?:self| own)\b/i, /\bonly\b/i, /\bat least 2\b/i, /\bunfinished tasks\b/i],
  notInTheFirstTurn: [/\bnot\b/i, /\bfirst turn\b/i],
  tellTheOwner: [/\btell\b/i, THE_OWNER, /\bone sentence\b/i, /\bhow many tasks\b/i],
  ownerCanAsk: [THE_OWNER, /\bask\b/i, /\bin this conversation\b/i],
  everyLevelItself: [/\bcreat/i, /\b(?:every|all|each)\b/i, /\blevels?\b/i, THE_OWNER, /\bask/i, /\b(?:itself|yourself)\b/i],
  outerFirst: [/\bouter\b/i, /\bfirst\b/i, /\bID\b/, /\bparent_project_id\b/],
})
function assertStates(text, keys, label) {
  for (const key of keys) {
    const missing = (sentence) => MEANING[key].filter((pattern) => !pattern.test(sentence))
    const nearest = sentencesOf(text).reduce((best, sentence) => (missing(sentence).length < missing(best).length ? sentence : best), '')
    assert.deepEqual(missing(nearest).map(String), [], label + ', ' + key + ': not stated; missing from the nearest sentence ' + json(nearest))
  }
}
/** The rule of 2026-12-23, which no text may still state. */
const OLD_RULE = /only (?:the )?main(?: session)? (?:session )?(?:may )?creates? Projects|ask main to create|so that the owner can ask main/i
/** Wording that would state a count or rate limit on Projects (their depth has one since 2026-12-24). */
const LIMIT = /\bat most\b|\bmaximum\b|\bmax\b|\bno more than\b|\bup to (?:\d|one|two|three|four|five|ten)|\bonly (?:one|two|three|\d+)\b|(?<!\bno )\blimit|\bper (?:minute|hour|day|turn|session)\b/i
const definitionOf = (tool) => [tool.description, ...Object.values(tool.parameters?.properties ?? {}).map((property) => property.description ?? '')].join('\n')
const hintOf = async (w, info) => needsTasks(await w.callProject(info, T.project, createArgs(), { callId: callId('hint'), turn: TURN.wake }), 'hint').hint
const WHEN_ALLOWED = Object.freeze(['atOnceWhenAsked', 'alone', 'notInTheFirstTurn', 'tellTheOwner'])

for (const taskSessions of [true, false]) {
  const mode = 'taskSessions ' + taskSessions
  for (const [where, read, states] of [
    ['the Project guide', (w, info) => guideText(info), WHEN_ALLOWED],
    ['the Project tool\'s description', (w, info) => info.tools.get(T.project).description, WHEN_ALLOWED],
    ['the refusal\'s hint', hintOf, ['alone', 'ownerCanAsk']],
  ]) {
    test('TB2A-PROJ-CREATE-WORD-01 ' + mode + ': ' + where + ' says when a Project session may open a sub-Project: ' + states.join(', '), async (t) => {
      const { w, info } = await world(t, { taskSessions })
      assertStates(await read(w, info), states, where)
    })
  }
  test('TB2A-PROJ-CREATE-WORD-02 ' + mode + ': no text of a Project session or of main\'s Project tool still says that only main creates Projects, and the Project session\'s tool takes no parent', async (t) => {
    const { w, info } = await world(t, { taskSessions })
    const guide = guideText(info)
    for (const text of [guide, ...[...info.tools.values()].map(definitionOf), await hintOf(w, info), definitionOf((await w.mainInfo()).tools.get(T.project))]) assert.doesNotMatch(text, OLD_RULE)
    assert.equal(Object.hasOwn(info.tools.get(T.project).parameters.properties, PARENT), false, 'no parent argument')
    assert.doesNotMatch(guide, /session-control/i, 'no blanket denial of session-control tools')
  })
  test('TB2A-MAIN-CREATE-WORD-01 ' + mode + ': main\'s taskboard_project says that main creates every level the owner asked for itself, the outer one first, its ID as parent_project_id', async (t) => {
    const { w } = await world(t, { taskSessions })
    assertStates(definitionOf((await w.mainInfo()).tools.get(T.project)), ['everyLevelItself', 'outerFirst'], 'main')
  })
  test('TB2A-PROJ-CREATE-WORD-03 ' + mode + ': no guide and no taskboard_project definition states a count or rate limit on Projects', async (t) => {
    const { w, info } = await world(t, { taskSessions })
    const texts = [await w.mainInfo(), info].map((role) => guideText(role) + '\n' + definitionOf(role.tools.get(T.project)))
    const about = texts.flatMap(sentencesOf).filter((sentence) => /\b(?:creat|opens?\b)/i.test(sentence) && /\bProjects?\b/i.test(sentence))
    assert.ok(about.length > 0, 'precondition: creating Projects is described')
    assert.deepEqual(about.filter((sentence) => LIMIT.test(sentence) && !/\b(?:levels?|depth|deep)\b/i.test(sentence)), [])
  })
}
