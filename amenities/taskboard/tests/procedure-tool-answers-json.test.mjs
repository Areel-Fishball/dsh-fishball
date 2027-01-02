// What the board's tools answer, sent through DSH's own check (owner's report, 2027-01-02: the model read "returned invalid output:
// value is not lossless JSON" for a step it had finished). Black box, from the requirements only:
// P1 every answer of every board tool, and every refusal it returns, is lossless JSON (no undefined, NaN, function, cycle), and so
//    is what the model reads of it; P2 the stored board never holds a key whose value is undefined (after each call, and in between).
// The tools are the ones the row registers for main, a Project's session and a task's session, each wrapped as it is registered
// (`checkedWorld`), so every call of a case is checked, whoever makes it. The check is DSH's: `isJsonValue` of dsh-util-values, by
// whose rules its tool pipeline (dsh-tools, snapshotToolValue) refuses an answer; it says only yes or no, so the path in a message
// is found by asking it again about each value inside.
// World: ./task-worktrees/world.mjs (the real row; a target that answers a merge), and for a task with a procedure its board on ./steps/world.mjs, whose
// DSH takes the board's own starts: the board runs the steps (fishball-core's DESIGN §53), so here only its work sessions' last replies, the owner's
// answers and what is left to the sessions' own tools move a step. Techniques: ST (a procedure's whole life; a task without one; a step a model judges),
// EP (each role's tools, each action of them as registered), DT (a refusal by role), BVA (one closed task too many). The last two rows sum up what the
// others did.
import assert from 'node:assert/strict'
import test from 'node:test'
import { importDsh } from 'fishball-test-helpers/dsh'
import { TB2A } from './tb2a/world.mjs'
import { P, QUESTION, TARGET, W1, accepted, json, next, until, work } from './ps1-worker/world.mjs'
import { A, PLACE, S as STEP, SPEC, stagesOf } from './steps/world.mjs'
import { MERGED, S, board as worktreeBoard, drivenBoard, kept, made, quiet } from './task-worktrees/world.mjs'

const { isJsonValue } = await importDsh('dsh-util-values')

const ROLE = Object.freeze({ main: 'main', project: 'project', task: 'task' })
const T = Object.freeze({
  ...TB2A.tool,
  readOwn: 'taskboard_read_own', blockOwn: 'taskboard_block_own', submitOwn: 'taskboard_submit_own', watchOwn: 'taskboard_watch_own',
  appendOwn: 'taskboard_append_own', askProject: 'taskboard_ask_project', reportOwn: 'taskboard_report_own', giveUpOwn: 'taskboard_give_up_own',
})
/** The actions of each tool that has some, by the role it is registered for, as the requirement names them. */
const MANAGER_ACTIONS = Object.freeze({
  [T.task]: ['start', 'message', 'answer', 'escalate', 'stop', 'resume', 'pass', 'ask_owner', 'send_back', 'approve_block', 'refuse_block', 'block', 'merge', 'go_without_merge'],
  [T.step]: [A.skip, A.redo, A.block, A.revise],
  [T.procedure]: ['list', 'create', 'update', 'delete'],
  [T.watch]: ['pause', 'resume'],
  [T.projectExchange]: ['ask', 'answer'],
})
const ACTIONS = Object.freeze({
  [ROLE.main]: { ...MANAGER_ACTIONS, [T.project]: ['create', 'start', 'archive'] },
  [ROLE.project]: { ...MANAGER_ACTIONS, [T.project]: ['create', 'archive'] },
  [ROLE.task]: { [T.step]: [A.place, A.redo, A.done, A.skip, A.block] },
})
/** What no case can drive to a successful answer here, `role tool action`: why. */
const NOT_DRIVEN = Object.freeze({})

const ROUTE = Object.freeze({ approve: '/api/fishball-taskboard/approve', sendBack: '/api/fishball-taskboard/send-back', reopen: '/api/fishball-taskboard/reopen' })
/** The fields of a task's and a step's record that say why it waits; gone, not undefined, once it goes on. */
const WAITS = Object.freeze({ reason: 'blockedReason', block: 'block' })
const waitsFor = (record) => Object.values(WAITS).filter((field) => Object.hasOwn(record, field))
const LOOKED = 'fbtest compared it with the goal'
const REVIEW = Object.freeze({ whatToReview: 'fbtest what', howToVerify: 'fbtest how' })
const BRIEF = Object.freeze({ goal: 'fbtest goal', criteria: 'fbtest criteria', background: 'fbtest background' })
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" fill="currentColor"/></svg>'
const CARD = Object.freeze({ cardId: 'card-fbtest-answers', questionId: 'question-fbtest-answers' })
const DAY_MS = 86_400_000
/** How soon a short wait for a time is over. */
const SOON_MS = 250

// ------------------------------------------------------------------------------------------------ the check

/** Every path inside `value` that DSH's check refuses by itself, as `$.task.blockedReason = undefined`. */
function violations(value, at = '$', above = []) {
  if (isJsonValue(value)) return []
  if (value === null || typeof value !== 'object') return [at + ' = ' + String(value)]
  if (above.includes(value)) return [at + ' = a cycle']
  const inner = Object.entries(value).flatMap(([key, item]) => violations(item, at + (Array.isArray(value) ? '[' + key + ']' : '.' + key), [...above, value]))
  return inner.length > 0 ? inner : [at + ' = no plain JSON by itself (' + (value.constructor?.name ?? 'no prototype') + ')']
}
/** Every path under which a stored board holds an undefined, its records named by their id. */
function holes(value, at = 'board') {
  if (value === undefined) return [at]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, item]) => holes(item, at + (Array.isArray(value) ? '[' + (item?.id ?? key) + ']' : '.' + key)))
}

/** `role tool action` of every call that answered ok, and by `role tool` the actions of every tool the row registered as its schema names them, over all cases. */
const driven = new Set()
const registered = new Map()
/** The actions a registered tool's schema offers the model, as "Required: a | b | c."; none without an action. */
const offered = ({ parameters }) => parameters?.properties?.action?.description.replace(/^Required: /, '').replace(/\.$/, '').split(' | ') ?? []
/** The paths, without ids, at which any stored board of any case held an undefined, those of a write in the middle of a call too. */
const between = new Set()
let writes = 0
const nameOf = (...parts) => parts.filter((part) => part !== undefined).join(' ')

/**
 * A board on which every tool, as the row registers it, has each answer checked; `w.wrong` and `w.holes`: what was found, each once.
 * `makes`: the world, one whose DSH takes the board's own starts where a task has a procedure.
 */
async function checkedWorld(t, { makes = drivenBoard, ...options } = {}) {
  const w = await makes(t, { answer: () => MERGED, ...options })
  // Members of core this world has not: a Project's conversation, and the archive of a task's session that its manager ends.
  w.instance.projectSessions.conversation = async () => [{ seq: 1, at: 1, speaker: 'owner', text: 'fbtest said before' }]
  w.instance.taskSessions.archiveTask = async (taskId) => ({ ok: true, taskId, cleared: { pending: 0, continuation: false }, archive: { attempted: true, archived: true } })
  const [wrong, holed] = [new Set(), new Set()]
  const calls = []
  let seen = 0
  /** The board as stored now, after the call `name`. */
  const checkBoard = (name) => { for (const path of holes(w.doc())) holed.add(name + ': ' + path) }
  const set = w.domain.global.set
  w.domain.global.set = (doc) => { writes += 1; for (const path of holes(doc)) between.add(path.replaceAll(/\[[^\]]*\]/g, '[]')); return set(doc) }
  const checked = (role, tool) => {
    registered.set(nameOf(role, tool.name), offered(tool))
    return {
      ...tool,
      async execute(args, exec) {
        const call = nameOf(role, tool.name, args?.action)
        let value
        try { value = await tool.execute(args, exec) } catch (error) { wrong.add(call + ' threw ' + String(error?.message ?? error)); throw error }
        const found = violations(value)
        for (const path of found) wrong.add(call + (value?.ok === true ? '' : ' refused ' + value?.code) + ': ' + path)
        // DSH asks for what the model reads, and for the page's own fields, only of an answer it took.
        if (found.length === 0) {
          for (const path of violations(tool.output.render(args, value))) wrong.add(call + ' as the model reads it: ' + path)
          for (const path of violations(tool.output.presentationMeta?.(args, value) ?? {})) wrong.add(call + ' for the page: ' + path)
        }
        calls.push({ role, name: tool.name, action: args?.action, ok: value?.ok })
        if (value?.ok === true) driven.add(call)
        checkBoard(call)
        return value
      },
    }
  }
  const wrap = (setups, role) => setups.forEach((setup, at) => {
    setups[at] = { ...setup, fn: (scope, ...rest) => setup.fn({ ...scope, tools: { ...scope.tools, register: (tool) => scope.tools.register(checked(role, tool)) } }, ...rest) }
  })
  wrap(w.state.mainSetups, ROLE.main)
  wrap(w.state.projectSetups, ROLE.project)
  wrap(w.state.taskSetups, ROLE.task)
  return Object.assign(w, {
    calls,
    /** Nothing found yet, on a board that was really called. */
    assertClean(label) {
      assert.ok(calls.length > seen, label + ': the tools were called')
      seen = calls.length
      checkBoard(label)
      assert.deepEqual([...wrong], [], label + ': DSH takes every answer')
      assert.deepEqual([...holed], [], label + ': no key of the stored board is undefined')
    },
  })
}

// ------------------------------------------------------------------------------------------------ what the sessions do

const statuses = (w, id) => w.steps(id).map(({ status }) => status)
const stepArgs = (w, id, name, action, more) => ({ taskId: id, ...(name === undefined ? {} : { stepId: w.step(id, name).id }), action, ...more })
/** The task's own session, and its manager's, on its step `name`, or on none. */
const ownStep = async (w, id, name, action, more) => { const out = accepted(await w.own(id, T.step, stepArgs(w, id, name, action, more)), 'own step ' + action + ' ' + name); await w.quiet(); return out }
const leadStep = async (w, lead, id, name, action, more) => { const out = accepted(await w.manage(lead, T.step, stepArgs(w, id, name, action, more)), 'step ' + action + ' ' + name); await w.quiet(); return out }
/** The same for a step that is done again, by the session that did it or a new one: the board gives it its work once its last call is some time ago. */
const redone = async (w, out) => { const answer = await out; await w.clock.pass(SPEC.retryMs); await w.quiet(); return answer }
/** What the owner's two cards about a task's steps offer, and their answer to the one that is open. */
const CARDS = Object.freeze({ skip: 'Skip This Step', doIt: 'Do It', change: 'Change It', keep: 'Keep It' })
async function ownerSays(w, label, words) {
  const open = w.questions().filter(({ question }) => question.options.some((option) => option.label === label))
  assert.equal(open.length, 1, 'precondition: one card offers ' + label + ': ' + json(w.questions()))
  await w.answers(open[0], label, words)
}
/** A task's step that stopped is sent back to work by its task session. */
const sentOn = async (w, id, name) => accepted(await w.tells(id, name, w.on(id, name), 'fbtest go on with it'), 'sent on: ' + name)
const own = async (w, id, name, args = {}) => accepted(await w.own(id, name, { taskId: id, ...args }), name)
const act = async (w, lead, action, args) => accepted(await w.act(lead, action, args), action)
const use = async (w, lead, name, args = {}) => accepted(await w.manage(lead, name, args), nameOf(name, args.action))
/** A refusal as a value, by `code` when the case names one. */
function isRefused(out, code, label) {
  assert.equal(out?.ok, false, label + ' refused: ' + json(out))
  if (code === undefined) assert.equal(typeof out.code, 'string', label + ': ' + json(out))
  else assert.equal(out.code, code, label + ': ' + json(out))
}
const soon = (times = 1) => new Date(Date.now() + times * SOON_MS).toISOString()
const tomorrow = () => new Date(Date.now() + DAY_MS).toISOString()

/** Everybody who can read the task reads it, as an index and whole; answers its card. */
async function readAll(w, lead, id) {
  await use(w, P.default, T.read)
  await use(w, P.default, T.read, { taskIds: [id] })
  await use(w, lead, T.read)
  const [card] = (await use(w, lead, T.read, { taskIds: [id] })).tasks
  if (![S.done, S.dropped].includes(w.task(id).status) && w.sessionOf(id)) await own(w, id, T.readOwn)
  assert.equal(card.id, id)
  return card
}
/** A new, idle work session of `id`, in the task's worktree. */
let sessions = 0
const staff = async (w, id) => {
  const session = 'session-fbtest-answers-' + ++sessions
  await w.worker(id, session, 'idle', { worktree: made(id) })
  return session
}
/** The owner decides on the review that waits for them: the task's, or its step `name`. */
async function owner(w, id, route, { name, ...more } = {}) {
  const { version, review } = w.task(id)
  const reviewId = name === undefined ? review.id : w.step(id, name).review_record.id
  return accepted(await w.ownerPost(route, { taskId: id, reviewId, ...(route === ROUTE.approve ? { expectedVersion: version } : {}), ...more }), route)
}
/** A Project main creates, with its own session at work. */
async function project(w, name = next('Project').replaceAll('.', '')) {
  const out = await use(w, P.default, T.project, { action: 'create', name, ...BRIEF })
  await w.settle(12)
  const created = w.doc().projects.find((item) => item.name === name)
  assert.equal(created?.projectSessionStatus, TB2A.session.status.active, 'precondition: its session: ' + json(out))
  return created.id
}
/** A task of `lead` with its own session at work. */
async function led(w, lead, more = {}) {
  const { created: [{ id }] } = await use(w, lead, T.add, { tasks: [work(more)] })
  await act(w, lead, 'start', { taskId: id })
  return id
}
/** `id` submits its result; what its manager judges it with. */
async function submitted(w, lead, id, words = { checked: LOOKED }) {
  await own(w, id, T.submitOwn, { review: REVIEW })
  await readAll(w, lead, id)
  return { taskId: id, reviewId: w.task(id).review.id, ...words }
}
/** An idle work session of `id` runs, so that the task goes on. */
async function staffOn(w, id) {
  const known = w.doc().bindings.find((item) => item.taskId === id && item.endedAt === undefined)?.sessionId ?? await staff(w, id)
  await w.setWorker(known, 'running')
  await w.setWorker(known, 'idle')
}

// ------------------------------------------------------------------------------------------------ P1, P2

test('ANSWER-EP-01 control: the check is DSH\'s own and refuses what a JSON text would lose, by its path', () => {
  const cycle = { task: {} }
  cycle.task.self = cycle
  assert.deepEqual([{ task: { id: 't', list: [1, null, 'x'] } }, { a: undefined }, { a: [{ b: Number.NaN }] }, { a() {} }, cycle].map((value) => violations(value).map((path) => path.split(' = ')[0])), [[], ['$.a'], ['$.a[0].b'], ['$.a'], ['$.task.self']])
  assert.deepEqual(holes({ tasks: [{ id: 't_1', title: 'x', [WAITS.reason]: undefined }], paused: null }), ['board.tasks[t_1].' + WAITS.reason])
})

/** Who a task is managed by: a Project's session, or main. */
const MANAGERS = Object.freeze([['a Project\'s', project], ['main\'s own', async () => P.default]])
for (const [label, make] of MANAGERS) {
  test('ANSWER-ST-01 a procedure\'s whole life, run by the board, of ' + label + ' task: parallel steps, one that says "Not done", waits that end, the owner\'s review of a step, a skip and a change of the steps on their card, steps done again, the acceptance, a merge that fails and is made again, a reopening: DSH takes every answer, a reason to wait is gone once the step goes on, and the stored board never holds an undefined', async (t) => {
    const w = await checkedWorld(t, { answer: ({ merge }) => (merge ? kept('conflict') : kept()) })
    const lead = await make(w)
    const [last, more] = [{ name: 'Last' }, { name: 'More', instruction: 'fbtest more' }]
    const stages = stagesOf([{ name: 'Left', instruction: 'fbtest left' }, 'Right'], [{ name: 'Look', review: true }, 'Extra', 'Spare'], last)
    const after = stagesOf({ name: 'Merge', merge: true }, 'Tell')
    const { procedure } = await use(w, lead, T.procedure, { action: 'create', name: 'fbtest library', stages })
    await use(w, lead, T.procedure, { action: 'update', id: procedure.id, expectedVersion: procedure.version, after })
    await use(w, lead, T.procedure, { action: 'list' })
    const id = await led(w, lead, { procedure: procedure.id })
    const other = await led(w, lead)
    const read = () => readAll(w, lead, id)
    /** The card's step `name`, as the manager reads it, and the stored one: each has no reason to wait, and the task is at work. */
    const goesOn = async (name) => {
      const card = await read()
      const shown = card.procedure.stages.flatMap(({ steps }) => steps).find((step) => step.name === name)
      for (const step of [w.step(id, name), shown]) assert.deepEqual([step.status, waitsFor(step)], [STEP.inProgress, []], name + ': ' + json(step))
      return card
    }
    // The board asks where the steps run, and opens both of the first stage once it is said.
    await w.quiet()
    assert.deepEqual(w.dsh.starts, [], 'precondition: nothing starts before')
    await read()
    await ownStep(w, id, 'Tell', A.place, { place: { ...PLACE, model: 'fbtest-model' } })
    await ownStep(w, id, undefined, A.place, { place: PLACE })
    assert.deepEqual(statuses(w, id).slice(0, 3), [STEP.inProgress, STEP.inProgress, STEP.pending])
    assert.deepEqual(['Left', 'Right'].map((name) => w.startsOf(id, name).length), [1, 1], 'the board started both')
    await read()
    w.assertClean('started')

    // Left stops with a reason and asks to wait: refused, sent back to work, asked again and approved for the other task. Right stops without the line,
    // and its manager makes it wait.
    const needs = { reason: 'fbtest no design yet', hook: { kind: 'prerequisites', needs: ['fbtest the design'] } }
    await w.handsIn(id, 'Left', SPEC.notDone + ': fbtest no design yet')
    await read()
    const first = await ownStep(w, id, 'Left', A.block, { block: needs })
    await read()
    await act(w, lead, 'refuse_block', { taskId: id, requestId: first.requestId, text: 'fbtest go on' })
    await sentOn(w, id, 'Left')
    await goesOn('Left')
    await w.handsIn(id, 'Left', SPEC.notDone + ': fbtest no design yet')
    const second = await ownStep(w, id, 'Left', A.block, { block: needs })
    await act(w, lead, 'approve_block', { taskId: id, requestId: second.requestId, taskIds: [other], text: 'fbtest wait for it' })
    await read()
    await w.handsIn(id, 'Right', 'fbtest two lists are left')
    await leadStep(w, lead, id, 'Right', A.block, { block: { reason: 'fbtest until tonight', hook: { kind: 'time', at: soon(3) } } })
    assert.deepEqual([w.task(id).status, statuses(w, id).slice(0, 2)], [S.blocked, [STEP.blocked, STEP.blocked]])
    const waiting = await read()
    assert.deepEqual(waiting.procedure.stages[0].steps.map(({ block }) => block.reason), [needs.reason, 'fbtest until tonight'], 'the card says why they wait')
    w.assertClean('blocked')
    // The time comes: the board sends Right on by itself, and its reason to wait is gone.
    await until(() => w.messagesOf(id, 'Right').length === 1, 'the board told it to go on')
    await w.quiet()
    await goesOn('Right')
    w.assertClean('going on')

    // Only the owner may say: the task's own question card, and its answer; the task session sends Right on with it.
    await w.handsIn(id, 'Right', SPEC.notDone + ': fbtest only the owner may say')
    await ownStep(w, id, 'Right', A.block, { block: { reason: 'fbtest only the owner may say', hook: { kind: 'userFeedback', ...CARD } } })
    assert.equal(w.step(id, 'Right').status, STEP.blocked)
    await read()
    const answered = { taskId: id, sessionId: w.sessionOf(id), ...CARD, answer: { id: CARD.questionId, selected: ['fbtest yes'] } }
    assert.equal(accepted(await w.port().feedbackAnswered(answered)).resolved, true)
    await read()
    await sentOn(w, id, 'Right')
    await goesOn('Right')
    await w.handsIn(id, 'Right')
    await read()
    // What Left waited for is finished: it goes on by itself, asks the owner something itself, and goes on again.
    await act(w, lead, 'pass', await submitted(w, lead, other))
    await until(() => w.messagesOf(id, 'Left').length === 2, 'the board told it to go on')
    await w.quiet()
    const session = w.on(id, 'Left')
    await goesOn('Left')
    await w.setWorker(session, 'waiting')
    assert.equal((await read())[WAITS.reason], 'waiting_for_owner')
    await w.setWorker(session, 'running')
    const going = await goesOn('Left')
    for (const card of [w.task(id), going]) assert.deepEqual([card.status, waitsFor(card)], [S.inProgress, []], json(card))
    w.assertClean('its work session no longer waits for the owner')
    await w.handsIn(id, 'Left', '**' + SPEC.zh.done + '**\nfbtest did Left')
    assert.deepEqual(statuses(w, id), [STEP.done, STEP.done, STEP.inProgress, STEP.inProgress, STEP.inProgress, STEP.pending, STEP.pending, STEP.pending])
    await read()
    w.assertClean('the first stage is done')

    // What a task and its manager say to each other, and on the card.
    const question = await w.ask(id, next('which one?'), { stepId: w.step(id, 'Look').id })
    await read()
    await act(w, lead, 'answer', { taskId: id, requestId: question.id, text: 'fbtest the first' })
    const hard = await w.ask(id, next('may I?'), { stepId: w.step(id, 'Look').id })
    if (lead !== P.default) await act(w, lead, 'escalate', { taskId: id, requestId: hard.id, reason: 'fbtest only the owner may decide' })
    await act(w, P.default, 'escalate', { taskId: id, requestId: hard.id, reason: 'fbtest only the owner may decide', ownerQuestion: QUESTION })
    await read()
    await w.ownerAnswers()
    await read()
    await own(w, id, T.reportOwn, { text: 'fbtest half way' })
    await own(w, id, T.appendOwn, { text: 'fbtest also the index' })
    await use(w, lead, T.append, { id, text: 'fbtest and the cover' })
    await use(w, lead, T.update, { id, title: 'fbtest renamed', note: 'fbtest noted' })
    await act(w, lead, 'message', { taskId: id, text: 'fbtest how far are you?' })
    await read()
    w.assertClean('exchanged')

    // Both ask the owner to leave a step out: one is to be done, and its session then forgets the line; the other one is skipped.
    await ownStep(w, id, 'Extra', A.skip, { note: 'fbtest there is one already' })
    await read()
    await ownerSays(w, CARDS.doIt, 'fbtest but only the first half')
    await read()
    await leadStep(w, lead, id, 'Spare', A.skip, { note: 'fbtest not needed' })
    await read()
    await ownerSays(w, CARDS.skip)
    await w.handsIn(id, 'Extra', 'fbtest the first half is there')
    await read()
    await ownStep(w, id, 'Extra', A.done)
    assert.deepEqual(statuses(w, id).slice(2, 5), [STEP.inProgress, STEP.done, STEP.skipped])
    await read()
    w.assertClean('skipped and passed')
    // The owner's review of a step, sent back once.
    await w.handsIn(id, 'Look')
    assert.equal(w.step(id, 'Look').status, STEP.review)
    await read()
    await owner(w, id, ROUTE.sendBack, { name: 'Look', feedback: 'fbtest not yet' })
    await w.quiet()
    await goesOn('Look')
    await w.handsIn(id, 'Look', SPEC.done + '\nfbtest now it is')
    await read()
    await owner(w, id, ROUTE.approve, { name: 'Look' })
    await w.quiet()
    assert.deepEqual(statuses(w, id).slice(2, 6), [STEP.done, STEP.done, STEP.skipped, STEP.inProgress])
    await read()
    w.assertClean('the owner reviewed a step')

    // A stage more is added at once; to take it away again is the owner's, who keeps it first.
    const names = () => w.steps(id).map(({ name }) => name).slice(5)
    await leadStep(w, lead, id, undefined, A.revise, { stages: stagesOf(more) })
    assert.deepEqual([names(), w.questions()], [['Last', 'More', 'Merge', 'Tell'], []])
    await read()
    for (const [parts, answer, left] of [
      [{ stages: stagesOf('Other') }, CARDS.keep, ['Last', 'More', 'Merge', 'Tell']], [{ stages: stagesOf('Other') }, CARDS.change, ['Last', 'Other', 'Merge', 'Tell']],
      [{ stages: [], after }, CARDS.change, ['Last', 'Merge', 'Tell']],
    ]) {
      await leadStep(w, lead, id, undefined, A.revise, parts)
      await read()
      await ownerSays(w, answer, 'fbtest the owner has a reason')
      assert.deepEqual(names(), left, answer)
      await read()
    }
    w.assertClean('the steps were changed')

    // The last step, done and done again: by the session that did it, for the task session, and by a new one, for its manager.
    await w.handsIn(id, 'Last')
    await read()
    await redone(w, ownStep(w, id, 'Last', A.redo, { note: 'fbtest once more' }))
    await goesOn('Last')
    await w.handsIn(id, 'Last')
    await redone(w, leadStep(w, lead, id, 'Last', A.redo, { newSession: true }))
    await goesOn('Last')
    assert.equal(w.startsOf(id, 'Last').length, 2, 'precondition: a new session')
    await w.handsIn(id, 'Last')
    await read()
    w.assertClean('done again')

    // The result: sent back by its manager, submitted again, accepted; it goes on with its merge, which fails first.
    await act(w, lead, 'send_back', { ...await submitted(w, lead, id, {}), text: 'fbtest the cover is missing' })
    await read()
    await act(w, lead, 'pass', await submitted(w, lead, id))
    await w.quiet()
    assert.deepEqual([w.task(id).status, statuses(w, id).slice(6)], [S.blocked, [STEP.blocked, STEP.pending]])
    const unmerged = await read()
    assert.match(unmerged.procedure.stages[3].steps[0].block.reason, /conflict/i)
    await leadStep(w, lead, id, undefined, A.revise, { after: stagesOf('Tell', 'Bye') })
    await read()
    await act(w, lead, 'go_without_merge', { taskId: id })
    await read()
    await ownerSays(w, CARDS.doIt)
    await leadStep(w, lead, id, 'Merge', A.redo)
    assert.equal(w.step(id, 'Merge').status, STEP.blocked, 'precondition: it fails again')
    await read()
    w.assertClean('not merged')
    w.plan.answer = () => MERGED
    await leadStep(w, lead, id, 'Merge', A.redo)
    assert.deepEqual([w.task(id).status, statuses(w, id).slice(6), waitsFor(w.task(id)), waitsFor(w.step(id, 'Merge'))], [S.inProgress, [STEP.done, STEP.inProgress, STEP.pending], [], []])
    await goesOn('Tell')
    assert.equal(w.startsOf(id, 'Tell')[0].model, 'fbtest-model', 'precondition: where its place said')
    w.assertClean('accepted and merged')
    await w.handsIn(id, 'Tell')
    await read()
    await w.handsIn(id, 'Bye')
    await w.taskTurn(id)
    await until(() => w.task(id).status === S.done, 'the task is done after its last step')
    await read()
    w.assertClean('done')

    // The owner has it again; its manager drops it.
    accepted(await w.ownerPost(ROUTE.reopen, { taskId: id, expectedVersion: w.task(id).version, instruction: 'fbtest go on' }), 'reopen')
    await w.quiet()
    await read()
    await redone(w, ownStep(w, id, 'Left', A.redo, { note: 'fbtest from the start' }))
    await goesOn('Left')
    await use(w, lead, T.update, { id, status: S.dropped })
    await read()
    await use(w, lead, T.procedure, { action: 'delete', id: procedure.id })
    await read()
    w.assertClean('dropped')
  })
}

for (const [label, make] of MANAGERS) {
  test('ANSWER-ST-02 ' + label + ' task without a procedure: it waits, asks the owner, is stopped, gives up, is sent back and accepted, its work is merged or left out for who waits for it: DSH takes every answer, and the stored board never holds an undefined', async (t) => {
    const w = await checkedWorld(t, { makes: worktreeBoard, answer: () => kept() })
    const lead = await make(w)
    const [id, other] = [await led(w, lead), await led(w, lead)]
    await readAll(w, lead, id)
    // Its waits: as its manager judges them, by its own question card, by its manager alone.
    const soonOver = (reason) => ({ reason, hook: { kind: 'time', at: soon() } })
    const unlocked = () => until(() => w.task(id).block?.unlockedAt !== undefined, 'the wait is over')
    const resumed = async () => {
      await staffOn(w, id)
      assert.deepEqual([w.task(id).status, waitsFor(w.task(id)), waitsFor(await readAll(w, lead, id))], [S.inProgress, [], []], json(w.task(id)))
    }
    const refusedWait = await own(w, id, T.blockOwn, { block: { reason: 'fbtest later', hook: { kind: 'time', at: tomorrow() } } })
    await act(w, lead, 'refuse_block', { taskId: id, requestId: refusedWait.requestId, text: 'fbtest now' })
    await readAll(w, lead, id)
    const wait = await own(w, id, T.blockOwn, { block: { reason: 'fbtest until then', hook: { kind: 'time', at: soon(8) } } })
    await act(w, lead, 'approve_block', { taskId: id, requestId: wait.requestId })
    const blocked = await readAll(w, lead, id)
    assert.deepEqual([blocked.status, blocked.block.reason], [S.blocked, 'fbtest until then'], json(blocked.block))
    w.assertClean('blocked')
    await unlocked()
    await readAll(w, lead, id)
    await resumed()
    w.assertClean('resumed')
    await own(w, id, T.blockOwn, { block: { reason: 'fbtest only the owner may say', hook: { kind: 'userFeedback', ...CARD } } })
    await readAll(w, lead, id)
    accepted(await w.port().feedbackAnswered({ taskId: id, sessionId: w.sessionOf(id), ...CARD, answer: { id: CARD.questionId, selected: [], custom: 'fbtest yes' } }))
    await resumed()
    await use(w, lead, T.update, { id, status: S.blocked, block: soonOver('fbtest its manager says so') })
    await readAll(w, lead, id)
    await unlocked()
    await resumed()
    w.assertClean('resumed by everybody')

    // Its own watch, the Stop of its manager, and a task given up.
    await own(w, id, T.watchOwn, { watch: { prompt: 'fbtest is it there?', everyMinutes: 30 } })
    await readAll(w, lead, id)
    await use(w, lead, T.watch, { action: 'pause', id })
    await use(w, lead, T.watch, { action: 'resume', id })
    await own(w, id, T.watchOwn, { watch: null })
    await readAll(w, lead, id)
    await act(w, lead, 'stop', { taskId: id })
    await readAll(w, lead, id)
    await act(w, lead, 'resume', { taskId: id, text: 'fbtest go on' })
    await own(w, id, T.giveUpOwn, { reason: 'fbtest no way', progress: 'fbtest half' })
    await readAll(w, lead, id)
    await act(w, lead, 'message', { taskId: id, text: 'fbtest try the other way' })
    await readAll(w, lead, id)
    w.assertClean('watched, stopped, given up')

    // Its result: back from its manager, left to the owner, back from them, and accepted.
    await act(w, lead, 'send_back', { ...await submitted(w, lead, id, {}), text: 'fbtest something is missing' })
    await readAll(w, lead, id)
    await act(w, lead, 'ask_owner', await submitted(w, lead, id))
    await readAll(w, lead, id)
    await owner(w, id, ROUTE.sendBack, { feedback: 'fbtest not yet' })
    await readAll(w, lead, id)
    await act(w, lead, 'send_back', { ...await submitted(w, lead, id, {}), text: 'fbtest still missing' })
    await act(w, lead, 'ask_owner', await submitted(w, lead, id))
    await owner(w, id, ROUTE.approve)
    await quiet(w)
    assert.equal(w.task(id).status, S.done)
    await readAll(w, lead, id)
    w.assertClean('done, not merged')

    // Who waits for that work goes on without it, or with it once it is merged.
    await act(w, lead, 'block', { taskId: other, taskIds: [id], reason: 'fbtest needs its work' })
    await readAll(w, lead, other)
    await act(w, lead, 'go_without_merge', { taskId: other })
    await readAll(w, lead, other)
    await act(w, lead, 'merge', { taskId: id })
    w.plan.answer = () => MERGED
    await act(w, lead, 'merge', { taskId: id })
    await readAll(w, lead, id)
    // Filed and finished by its manager alone.
    await use(w, lead, T.update, { id: other, status: S.awaitingReview, review: REVIEW })
    await readAll(w, lead, other)
    await use(w, lead, T.update, { id: other, status: S.done })
    await readAll(w, lead, other)
    w.assertClean('merged')
  })
}

test('ANSWER-EP-02 main\'s own tools and the Projects\': cards that never started, watching tasks, procedures, memos, icons, messages and questions between Projects, a sub-Project opened and taken back: DSH takes every answer, and the stored board never holds an undefined', async (t) => {
  const w = await checkedWorld(t)
  const lead = await project(w)
  // A card without a session: a procedure set, taken away and set again; moved; waiting from the start.
  const inline = (name) => ({ name, stages: [{ steps: [{ name: 'One' }] }] })
  for (const manager of [P.default, lead]) {
    const { created } = await use(w, manager, T.add, { tasks: [
      work({ procedure: inline('fbtest inline') }), work({ note: 'fbtest noted', status: S.blocked, block: { reason: 'fbtest until tomorrow', hook: { kind: 'time', at: tomorrow() } } }),
      { kind: 'watching', status: S.watching, watch: { prompt: 'fbtest is it out?', everyMinutes: 60 } },
    ] })
    const [card, later, watching] = created.map(({ id }) => id)
    // To take the steps away again is the owner's to say, also before anybody worked on it.
    await use(w, manager, T.update, { id: card, procedure: null })
    await readAll(w, manager, card)
    await ownerSays(w, CARDS.change)
    for (const record of [w.task(card), await readAll(w, manager, card)]) assert.equal(Object.hasOwn(record, 'procedure'), false, 'the procedure is gone')
    await use(w, manager, T.update, { id: card, procedure: inline('fbtest another') })
    await readAll(w, manager, card)
    await use(w, manager, T.step, { taskId: card, stepId: w.step(card, 'One').id, action: A.skip, note: 'fbtest not needed' })
    await readAll(w, manager, card)
    await ownerSays(w, CARDS.skip)
    await readAll(w, manager, card)
    await readAll(w, manager, later)
    await use(w, manager, T.append, { id: card, text: 'fbtest more' })
    await use(w, manager, T.update, { id: watching, watch: { everyMinutes: 30 } })
    await use(w, manager, T.watch, { action: 'pause', id: watching })
    await readAll(w, manager, watching)
    await use(w, manager, T.watch, { action: 'resume', id: watching })
    await use(w, manager, T.update, { id: watching, status: S.dropped })
    await act(w, manager, 'start', { taskId: card })
    await readAll(w, manager, card)
    const { procedure } = await use(w, manager, T.procedure, { action: 'create', ...inline('fbtest library') })
    await use(w, manager, T.procedure, { action: 'list' })
    await use(w, manager, T.procedure, { action: 'delete', id: procedure.id })
    await use(w, manager, T.setProjectIcon, { svg: ICON })
    await use(w, manager, T.read)
    await use(w, manager, T.setProjectIcon, { svg: null })
    await use(w, manager, T.projectSearch)
    await use(w, manager, T.projectSearch, { q: 'fbtest' })
    w.assertClean('the tools of ' + (manager === P.default ? 'main' : 'a Project'))
  }
  // Main alone: its memos, a message to a Project, a start again.
  const added = await use(w, P.default, T.memo, { text: 'fbtest memo' })
  const memoId = added.memo?.id ?? w.doc().memos.at(-1).id
  await use(w, P.default, T.memo, { id: memoId, text: 'fbtest memo, changed' })
  await use(w, P.default, T.read)
  await use(w, P.default, T.memo, { id: memoId, delete: true })
  await use(w, P.default, T.projectMessage, { project: lead, text: 'fbtest go on' })
  await use(w, P.default, T.project, { action: 'start', id: lead })
  // A question each way.
  for (const [from, to] of [[P.default, lead], [lead, P.default]]) {
    const { exchangeId } = await use(w, from, T.projectExchange, { action: 'ask', projectId: to, text: 'fbtest which one?' })
    await use(w, to, T.projectExchange, { action: 'answer', exchangeId, text: 'fbtest the first' })
  }
  w.assertClean('main and between Projects')
  // A sub-Project with tasks of its parent, taken back with them; a whole Project reclaimed by main.
  const going = []
  for (let more = 0; more < 5; more += 1) going.push(await led(w, lead))
  await w.projectTurn(lead)
  await use(w, lead, T.project, { action: 'create', name: 'fbtest Sub', ...BRIEF, taskIds: going })
  await w.settle(12)
  const sub = w.doc().projects.find(({ name }) => name === 'fbtest Sub')
  await readAll(w, sub.id, going[0])
  await use(w, sub.id, T.update, { id: going[1], project_id: lead })
  await use(w, lead, T.read, { taskIds: [going[1]] })
  await use(w, lead, T.project, { action: 'archive', id: sub.id, takeTasks: true })
  await readAll(w, lead, going[0])
  await use(w, P.default, T.project, { action: 'archive', id: lead, takeTasks: true })
  await readAll(w, P.default, going[0])
  w.assertClean('reclaimed')
})

/** How the work session of a judged step stops: stopped by the owner, which leaves nothing to judge, or handed in. */
const STOPPED = [undefined, { outcome: 'stopped', stop: { kind: 'aborted', message: 'fbtest the turn was cancelled (user)' } }]
const HANDED_IN = [SPEC.done + '\nfbtest all is there']
const AGREES = Object.freeze({ verdict: 'done', note: 'fbtest it is complete' })
for (const [label, judge, asked, returns, isOwn] of [
  ['it was stopped, so nothing is judged, and it is judged once it is handed in', () => AGREES, 1, [STOPPED, HANDED_IN], false],
  ['the board has no model, so its task session judges', undefined, 0, [HANDED_IN], true],
  ['the model gives an answer that is none, so its task session judges', () => ({ verdict: 'maybe' }), 1, [HANDED_IN], true],
  ['the model fails, so its task session judges, which has it done again, and then it was stopped', () => { throw new Error('fbtest no quota') }, 2, [HANDED_IN, STOPPED, HANDED_IN], true],
  ['the model sends it back, and then finds it done', (() => { const answers = [({ targets }) => ({ verdict: 'redo', redoStepId: targets[0].id, note: 'fbtest the third is missing' }), () => AGREES]; return (data) => answers.shift()(data) })(), 2, [HANDED_IN, HANDED_IN], false],
]) {
  test('ANSWER-ST-04 a step that a model judges, its work session returned: ' + label + ': DSH takes every answer about the task afterwards, and the stored board never holds an undefined', async (t) => {
    const w = await checkedWorld(t, { judge })
    const lead = await project(w)
    const id = await led(w, lead, { procedure: { name: 'fbtest judged', stages: stagesOf([{ name: 'Judged', autoJudge: 'fbtest is it all there?' }, 'Beside'], 'Last') } })
    await ownStep(w, id, undefined, A.place, { place: PLACE })
    await readAll(w, lead, id)
    for (const [at, [text, how]] of returns.entries()) {
      // What the board did not send back by itself, its task session has done again.
      if (w.io.workers.get(w.on(id, 'Judged')) !== 'running') await redone(w, ownStep(w, id, 'Judged', A.redo, { note: 'fbtest again' }))
      await readAll(w, lead, id)
      await w.ends(w.on(id, 'Judged'), text, how)
      await w.clock.pass(SPEC.retryMs)
      await w.quiet()
      await readAll(w, lead, id)
      w.assertClean(label + ', return ' + (at + 1))
    }
    assert.equal(w.dsh.model.length, asked, 'precondition: how often the model was asked')
    assert.equal(w.step(id, 'Judged').status, isOwn ? STEP.inProgress : STEP.done, 'precondition: who judges')
    await w.handsIn(id, 'Beside')
    await use(w, lead, T.update, { id, note: 'fbtest noted' })
    if (isOwn) await ownStep(w, id, 'Judged', A.done)
    assert.deepEqual(statuses(w, id), [STEP.done, STEP.done, STEP.inProgress])
    await readAll(w, lead, id)
    w.assertClean(label)
  })
}

test('ANSWER-BVA-01 one closed task over what the board keeps, held only by its unmerged work: the answer of its merge, by which it leaves the board, is one DSH takes', async (t) => {
  const w = await checkedWorld(t, { makes: worktreeBoard, answer: () => kept(), config: { taskSessions: false, maxClosedTasks: 1 } })
  const lead = await project(w)
  const [older, newer] = [await led(w, lead), await led(w, lead)]
  await staff(w, older)
  await act(w, lead, 'pass', await submitted(w, lead, older))
  await quiet(w)
  // Everybody was told of it, so that only the work holds it; the newer one still has that before it.
  await w.projectTurn(lead)
  await w.projectTurn(lead)
  await act(w, lead, 'pass', await submitted(w, lead, newer))
  await quiet(w)
  assert.ok([older, newer].every((id) => w.task(id)?.status === S.done), 'precondition: both are kept')
  w.plan.answer = () => MERGED
  await act(w, lead, 'merge', { taskId: older })
  assert.equal(w.task(older), undefined, 'precondition: it left the board')
  w.assertClean('merged')
})

test('ANSWER-DT-01 what each tool refuses, by role: nothing given, something it does not know, something that is not there, and what the rules forbid: DSH takes every refusal, and nothing undefined is stored', async (t) => {
  const w = await checkedWorld(t, { answer: () => kept() })
  const lead = await project(w)
  const stages = stagesOf([{ name: 'Look', review: true }, 'Right'], 'Last')
  const [id, plain] = [await led(w, lead, { procedure: { name: 'fbtest inline', stages } }), await led(w, lead)]
  await ownStep(w, id, undefined, A.place, { place: PLACE })
  const gone = { id: 't_fbtest_gone', taskId: 't_fbtest_gone' }
  const callers = [
    [ROLE.main, await w.infoOf(P.default), (name, args) => w.manage(P.default, name, args)],
    [ROLE.project, await w.infoOf(lead), (name, args) => w.manage(lead, name, args)],
    [ROLE.task, await w.taskInfoOf(id), (name, args) => w.own(id, name, { taskId: id, ...args })],
  ]
  for (const [role, { tools }, call] of callers) {
    for (const name of tools.keys()) {
      isRefused(await call(name, { fbtest: 'unknown' }), undefined, name)
      const actions = Object.hasOwn(ACTIONS[role], name) ? [...ACTIONS[role][name], 'fbtest'] : [undefined]
      for (const action of actions) for (const more of [{}, gone, { text: 7, block: null, review: [], stages: {}, watch: 7, hook: 7 }]) await call(name, { ...(action === undefined ? {} : { action }), ...more })
    }
  }
  w.assertClean('asked for nonsense')
  /** [who, the tool, its arguments, the refusal]; in this order, over one board. */
  const step = (name) => w.step(id, name).id
  // Look is with the owner, and they are asked about Last; Right is at work, and so is a work session of the plain task and one of a submitted task.
  await w.handsIn(id, 'Look')
  await leadStep(w, lead, id, 'Last', A.skip, { note: 'fbtest not needed' })
  await w.setWorker(await staff(w, plain), 'running')
  const filed = await led(w, lead)
  const again = await staff(w, filed)
  const verdict = await submitted(w, lead, filed)
  await w.setWorker(again, 'running')
  assert.deepEqual(statuses(w, id), [STEP.review, STEP.inProgress, STEP.pending], 'precondition')
  w.assertClean('a step with the owner')
  const rows = [
    ['own', T.step, { action: A.done, stepId: step('Right') }, SPEC.code.byBoard],
    ['own', T.step, { action: A.done, stepId: step('Look') }, SPEC.code.byBoard],
    ['own', T.step, { action: A.done, stepId: step('Last') }, SPEC.code.notOpen],
    ['own', T.step, { action: A.redo, stepId: step('Look'), note: 'fbtest again' }, SPEC.code.ownersReview],
    ['own', T.step, { action: A.skip, stepId: step('Last'), note: 'fbtest not needed' }, SPEC.code.ownersQuestion],
    ['own', T.step, { action: A.skip, stepId: step('Right') }, W1.code.invalid],
    ['own', T.step, { action: A.redo, stepId: step('Right'), note: 'fbtest again', expectedVersion: 999 }, 'stale'],
    ['own', T.step, { action: A.done, stepId: 'ps_fbtest' }, W1.code.stepNotFound],
    ['own', T.step, { action: A.block, stepId: step('Last'), block: { reason: 'fbtest later', hook: { kind: 'time', at: tomorrow() } } }, SPEC.code.notOpen],
    ['own', T.step, { action: A.place, place: { target: TARGET.name } }, W1.code.invalid],
    ['own', T.step, { action: A.place, place: { ...PLACE, target: 'fbtest-nowhere' } }, 'TARGET_UNAVAILABLE'],
    ['own', T.step, { action: A.revise, stages: [] }, W1.code.invalid],
    ['lead', T.step, { taskId: id, action: A.done, stepId: step('Right') }, W1.code.invalid],
    ['lead', T.step, { taskId: id, action: A.place, place: PLACE }, W1.code.invalid],
    ['lead', T.step, { taskId: id, action: A.skip, stepId: step('Last'), note: 'fbtest not needed' }, SPEC.code.ownersQuestion],
    ['lead', T.step, { taskId: id, action: A.revise, after: stagesOf('Tell'), expectedVersion: 999 }, 'stale'],
    ['plain', T.submitOwn, { review: REVIEW }, 'SESSIONS_STILL_RUNNING'],
    ['lead', T.task, { action: 'pass', ...verdict }, 'REVIEW_SESSION_BUSY'],
    ['own', T.submitOwn, { review: REVIEW }, 'PROCEDURE_INCOMPLETE'],
    ['own', T.askProject, { question: 'fbtest?', stepId: 'ps_fbtest' }, undefined],
    ['lead', T.update, { id, status: S.awaitingReview, review: REVIEW }, 'PROCEDURE_INCOMPLETE'],
    ['lead', T.update, { id, procedure: null }, 'PROCEDURE_STARTED'],
    ['lead', T.update, { id: plain, status: S.done }, undefined],
    ['lead', T.step, { taskId: plain, action: A.redo, stepId: 'ps_fbtest' }, 'NO_PROCEDURE'],
    ['lead', T.task, { action: 'pass', taskId: plain, reviewId: 'review-fbtest', checked: LOOKED }, undefined],
    ['lead', T.task, { action: 'answer', taskId: plain, requestId: 'ex_fbtest', text: 'fbtest' }, W1.code.requestNotFound],
    ['lead', T.task, { action: 'merge', taskId: plain }, undefined],
    ['lead', T.task, { action: 'go_without_merge', taskId: plain }, undefined],
    ['lead', T.task, { action: 'resume', taskId: plain }, W1.code.notStopped],
    ['lead', T.task, { action: 'block', taskId: plain, taskIds: [plain], reason: 'fbtest itself' }, undefined],
    ['lead', T.project, { action: 'create', name: 'fbtest Sub', ...BRIEF }, TB2A.code.projectNeedsTasks],
    ['main', T.project, { action: 'archive', id: lead }, 'project-open-work'],
    ['main', T.project, { action: 'create', name: w.doc().projects.find((item) => item.id === lead).name, ...BRIEF }, TB2A.code.projectNameTaken],
    ['main', T.project, { action: 'rename', id: lead }, TB2A.code.projectNotAllowed],
    ['main', T.projectMessage, { project: P.default, text: 'fbtest' }, TB2A.code.defaultProject],
    ['main', T.projectExchange, { action: 'ask', projectId: P.default, text: 'fbtest?' }, 'project-not-related'],
  ]
  const call = { own: (name, args) => w.own(id, name, { taskId: id, ...args }), plain: (name, args) => w.own(plain, name, { taskId: plain, ...args }), lead: (name, args) => w.manage(lead, name, args), main: (name, args) => w.manage(P.default, name, args) }
  for (const [who, name, args, code] of rows) {
    isRefused(await call[who](name, args), code, nameOf(who, name, args.action))
  }
  const stranger = { agent: { id: 'session-fbtest-stranger', session: { id: 'session-fbtest-stranger' } } }
  isRefused(await w.manage(lead, T.append, { id: plain, text: 'fbtest' }, stranger), TB2A.code.projectNotOwned, 'another session, as a Project\'s')
  isRefused(await w.own(id, T.reportOwn, { taskId: id, text: 'fbtest' }, stranger), W1.code.notOwned, 'another session, as a task\'s')
  isRefused(await w.own(id, T.reportOwn, { taskId: plain, text: 'fbtest' }), W1.code.notOwned, 'another task')
  w.assertClean('refused by the rules')
  await use(w, lead, T.update, { id, status: S.dropped })
  isRefused(await w.manage(lead, T.append, { id, text: 'fbtest' }), W1.code.closed)
  isRefused(await w.act(lead, 'message', { taskId: id, text: 'fbtest' }), W1.code.closed)
  w.assertClean('closed')
})

test('ANSWER-ST-03 nor does any board that was stored in between, in the middle of a call or by the board itself', () => {
  assert.ok(writes > 0, 'the boards were written')
  assert.deepEqual([...between], [])
})

test('ANSWER-EP-03 every tool the board registers, for each role, was called with success at least once, and so was each of its actions as its schema names them now', () => {
  assert.ok(registered.size > 0, 'the row registered its tools')
  const named = Object.entries(ACTIONS).flatMap(([role, tools]) => Object.entries(tools).map(([name, actions]) => [nameOf(role, name), actions]))
  assert.deepEqual(Object.fromEntries([...registered].filter(([, actions]) => actions.length > 0)), Object.fromEntries(named), 'the actions of each tool: these rows know all of them')
  const all = [...registered].flatMap(([tool, actions]) => (actions.length > 0 ? actions.map((action) => nameOf(tool, action)) : [tool]))
  assert.deepEqual(all.filter((call) => !driven.has(call) && !Object.hasOwn(NOT_DRIVEN, call)), [], 'what never answered ok')
  assert.deepEqual(Object.keys(NOT_DRIVEN).filter((call) => !all.includes(call) || driven.has(call)), [], 'an exception that is none')
})
