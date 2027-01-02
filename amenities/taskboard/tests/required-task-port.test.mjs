// Required task start, the task board's port (dsh-fishball/packages/core/contracts/index.d.ts FishballTaskPort; the
// lead's requirement of 2026-12-16): service.taskPort.check(TaskStartArgs) runs the attach's own rules against the
// board as it is and writes nothing (no commit: same revision, versions, activity, bindings and procedure; nothing
// reserved); service.taskPort.attach(TaskStartAttach) attaches the started session, the only way a work session comes to a
// task. A refusal resolves {ok: false, code, field?}, the same from both for the same input; neither method rejects.
// Updated, DESIGN §53: while a procedure runs the board itself starts its steps' sessions, so the check of any other start, which
// comes before it, is refused STEP_BY_BOARD; the attach of the board's own start (./steps/world.mjs: a whole one) has its rules as before.
// Techniques: decision table (task state x step argument -> code, across check and attach), state
// transitions (an unopened procedure stays unopened through refused checks; the attach opens it and claims the step), EP (a
// missing, non-string or non-record argument). Written by the implementing agent: this session could not start a subagent.
import assert from 'node:assert/strict'
import test from 'node:test'
import { BLOCK, PROCEDURE, STATUS, json, stepNamed, v4World } from './v4-support.mjs'

/** The refusal codes the port passes on unchanged (TASK_START.refusal and the step codes). */
const CODE = Object.freeze({
  notFound: 'not-found', taskClosed: 'TASK_CLOSED', stepRequired: 'STEP_REQUIRED', alreadyBound: 'SESSION_ALREADY_BOUND',
  stepNotFound: 'STEP_NOT_FOUND', stepNotOpen: 'STEP_NOT_OPEN', alreadyStaffed: 'STEP_ALREADY_STAFFED', invalidInput: 'invalid-input',
  byBoard: 'STEP_BY_BOARD',
})
const FIELD = Object.freeze({ taskId: 'taskId', stepId: 'stepId', sessionId: 'sessionId' })
/** Test data: well-formed IDs no task holds, and the endpoint epoch of v4-support's one fake target (not exported there). */
const MISSING = Object.freeze({ task: 't_00000000-0000-4000-8000-0000000000ff', step: 'ps_00000000-0000-4000-8000-0000000000ff' })
const EPOCH = 'e-fbtestv4aaaaaaaaaa'
let sessionCount = 0
const newSession = () => 'session-fbtest-port-' + ++sessionCount

const port = (w) => w.service.taskPort
/** port.attach's arguments: the started session on the board's one connected target. */
function attachArgs(w, taskId, stepId, sessionId = newSession()) {
  const [{ targetId }] = w.service.view().targets
  return { taskId, ...(stepId === undefined ? {} : { stepId }), targetId, endpointEpoch: EPOCH, sessionId }
}
/** A refusal's comparable part. */
const refusalOf = (out) => ({ ok: out?.ok, code: out?.code, field: out?.field })
/** A start that is the board's own to make: refused, with a hint (contract §3 Own steps). */
function refusedByBoard(out, label = '') {
  assert.deepEqual([out?.ok, out?.code], [false, CODE.byBoard], label + json(out))
  assert.ok(typeof out.hint === 'string' && out.hint.trim() !== '', label + 'a hint: ' + json(out))
}

/** `work` committed nothing: the very same document (no write at all), so no revision, version, activity or binding change. */
async function writesNothing(w, work) {
  await w.tick()
  const before = w.doc()
  const commits = w.commits.length
  const out = await work()
  assert.equal(w.doc(), before, 'the board document was replaced: ' + json(out))
  assert.equal(w.commits.length, commits, 'a commit happened: ' + json(out))
  return out
}
const openTask = (w, title) => w.addOne(title)
const procedureTask = (w, title) => w.addOne(title, { status: STATUS.inProgress, procedure: PROCEDURE([['A'], ['B']]) })

test('TBPORT-ST-01: check on an open task answers {ok: true} and writes nothing (revision, version, activity, bindings); repeated checks reserve nothing; the attach then binds the started session', async (t) => {
  const w = await v4World(t)
  const id = await openTask(w, 'fbtest port open')
  const task = w.task(id)
  const activity = json(w.doc().activity[id] ?? [])
  for (let i = 0; i < 2; i += 1) {
    const out = await writesNothing(w, () => port(w).check({ taskId: id }))
    assert.deepEqual(out, { ok: true })
  }
  assert.deepEqual([w.task(id).version, json(w.doc().activity[id] ?? []), w.doc().bindings], [task.version, activity, []])
  assert.deepEqual([w.service.attach, w.service.detach], [undefined, undefined], 'the port\'s attach is the only one')
  const args = attachArgs(w, id)
  const out = await port(w).attach(args)
  assert.equal(out?.ok, true, json(out))
  assert.deepEqual(Object.keys(out).sort(), ['bindingId', 'ok'])
  const bound = w.doc().bindings.filter((b) => b.endedAt === null)
  assert.deepEqual(bound.map((b) => [b.bindingId, b.taskId, b.targetId, b.endpointEpoch, b.sessionId]), [[out.bindingId, id, args.targetId, EPOCH, args.sessionId]])
  assert.equal(w.doc().activity[id][0].kind, 'attach', 'the attach is logged')
})

test('TBPORT-ST-02: check of a first-stage step of an unopened procedure, a start of its task\'s own, is refused STEP_BY_BOARD and leaves it unopened with no claim; the attach of the board\'s start opens it and claims the step; a second attach on that step is STEP_ALREADY_STAFFED', async (t) => {
  const w = await v4World(t)
  const id = await w.addOne('fbtest port unopened', { status: STATUS.blocked, block: BLOCK.time(), procedure: PROCEDURE([['A', 'B'], ['C']]) })
  const stepA = stepNamed(w.task(id), 'A')
  const procedure = json(w.task(id).procedure)
  for (let i = 0; i < 2; i += 1) {
    refusedByBoard(await writesNothing(w, () => port(w).check({ taskId: id, stepId: stepA.id })))
  }
  assert.equal(json(w.task(id).procedure), procedure, 'the procedure is unchanged (not opened, no worker)')
  const out = await port(w).attach(attachArgs(w, id, stepA.id))
  assert.equal(out?.ok, true, json(out))
  assert.notEqual(stepNamed(w.task(id), 'A').status, stepA.status, 'the attach opened the first stage')
  assert.equal(w.doc().bindings.find((b) => b.bindingId === out.bindingId)?.stepId, stepA.id)
  const again = await writesNothing(w, () => port(w).attach(attachArgs(w, id, stepA.id)))
  assert.deepEqual(refusalOf(again), { ok: false, code: CODE.alreadyStaffed, field: FIELD.stepId })
})

/**
 * Decision table: the board state and the arguments, and the one code check and attach both answer; on an incomplete procedure
 * (`byBoard`) that is the attach's, and the check is refused before any of it.
 * `setup(w)` answers {taskId, stepId?}; each caller gets a session of its own, so only the task and step decide.
 */
const ROWS = Object.freeze([
  ['unknown task', CODE.notFound, FIELD.taskId, async () => ({ taskId: MISSING.task })],
  ['dropped task', CODE.taskClosed, FIELD.taskId, async (w) => {
    const taskId = await openTask(w, 'fbtest port dropped')
    await w.ok({ id: taskId, status: STATUS.dropped })
    return { taskId }
  }],
  ['done task', CODE.taskClosed, FIELD.taskId, async (w) => {
    const taskId = await openTask(w, 'fbtest port done')
    await w.finish(taskId)
    return { taskId }
  }],
  ['incomplete procedure, no stepId', CODE.stepRequired, FIELD.stepId, async (w) => ({ taskId: await procedureTask(w, 'fbtest port no step') })],
  ['incomplete procedure, unknown stepId', CODE.stepNotFound, FIELD.stepId, async (w) => ({ taskId: await procedureTask(w, 'fbtest port bad step'), stepId: MISSING.step })],
  ['incomplete procedure, a later stage\'s step', CODE.stepNotOpen, FIELD.stepId, async (w) => {
    const taskId = await procedureTask(w, 'fbtest port pending step')
    return { taskId, stepId: stepNamed(w.task(taskId), 'B').id }
  }],
  ['incomplete procedure, a staffed step', CODE.alreadyStaffed, FIELD.stepId, async (w) => {
    const taskId = await procedureTask(w, 'fbtest port staffed step')
    const stepId = stepNamed(w.task(taskId), 'A').id
    await w.attach(taskId, { stepId, sessionId: newSession() })
    return { taskId, stepId }
  }],
  ['non-string taskId', CODE.invalidInput, FIELD.taskId, async () => ({ taskId: 42 })],
])
for (const [label, code, field, setup] of ROWS) {
  const byBoard = label.startsWith('incomplete procedure')
  test('TBPORT-DT-01 ' + label + ': ' + (byBoard ? 'check refuses STEP_BY_BOARD, attach ' : 'check and attach both refuse ') + code + ' (field ' + field + ') and the board is unchanged', async (t) => {
    const w = await v4World(t)
    const { taskId, stepId } = await setup(w)
    const answers = await writesNothing(w, async () => ({
      check: await port(w).check({ taskId, ...(stepId === undefined ? {} : { stepId }) }),
      attach: await port(w).attach(attachArgs(w, taskId, stepId)),
    }))
    const expected = { ok: false, code, field }
    if (byBoard) refusedByBoard(answers.check, 'check: ')
    else assert.deepEqual(refusalOf(answers.check), expected, 'check: ' + json(answers.check))
    assert.deepEqual(refusalOf(answers.attach), expected, 'attach: ' + json(answers.attach))
  })
}

test('TBPORT-DT-02: a session already bound to another task: check (no session yet) is ok; attach refuses SESSION_ALREADY_BOUND (field sessionId); the board is unchanged', async (t) => {
  const w = await v4World(t)
  const first = await openTask(w, 'fbtest port first')
  const second = await openTask(w, 'fbtest port second')
  const sessionId = await w.attach(first, { sessionId: newSession() })
  const answers = await writesNothing(w, async () => ({
    check: await port(w).check({ taskId: second }),
    attach: await port(w).attach(attachArgs(w, second, undefined, sessionId)),
  }))
  assert.deepEqual(answers.check, { ok: true })
  assert.deepEqual(refusalOf(answers.attach), { ok: false, code: CODE.alreadyBound, field: FIELD.sessionId }, json(answers))
})

test('TBPORT-EP-01: a missing or non-record argument resolves invalid-input from both methods (never a rejection) and writes nothing', async (t) => {
  const w = await v4World(t)
  for (const args of [undefined, null, 'fbtest', [], 7]) {
    const answers = await writesNothing(w, async () => [await port(w).check(args), await port(w).attach(args)])
    for (const out of answers) assert.deepEqual([out?.ok, out?.code], [false, CODE.invalidInput], json({ args, out }))
  }
})
