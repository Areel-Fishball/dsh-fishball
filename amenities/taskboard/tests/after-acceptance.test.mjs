// A procedure that goes on after the acceptance (fishball-core's DESIGN §48): `after`, its merge step, the end of such a task, and
// what the owner accepted staying as it was. The board runs the steps (§53); who may take one away is step-owner-cards'. Black box,
// from the requirements only; world: ./task-worktrees/world.mjs (its drivenBoard). The page's editor and card rows: after-acceptance-page.
// Techniques: BVA (stages and after together, a merge step's shape, three attempts), DT (who accepted it; the merge's answer; who
// touches a merge step x how it stands; redo and revise before and after the acceptance), ST (accepted -> its steps -> merged -> the
// task session's turn over -> done; away and back; running, stopped; skipped on the owner's card; restarted; reopened).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A } from './tb2a/world.mjs'
import { P, T1, TARGET, W1, accepted, json, next, refused, work } from './ps1-worker/world.mjs'
import { PLACE } from './steps/world.mjs'
import { APART_MS, CLOSE, MERGE, MERGED, OTHER_REPO, REPO, S, WITHOUT, accept, activity, branchOf, card, drivenBoard, drop, entries, entry, isWaiting, kept, made, notices, reopen, unmerged, waits, working } from './task-worktrees/world.mjs'

const ROUTE = '/api/fishball-taskboard/procedure'
const APPROVE = '/api/fishball-taskboard/approve'
const CODE = Object.freeze({ notOpen: 'STEP_NOT_OPEN', byBoard: 'STEP_BY_BOARD', incomplete: 'PROCEDURE_INCOMPLETE' })
const STEP = Object.freeze({ pending: 'pending', inProgress: 'in_progress', blocked: 'blocked', review: 'awaiting_review', done: 'done', skipped: 'skipped' })
/** What the owner's cards about a step left out and about a changed procedure offer (§53.4). */
const CARD = Object.freeze({ skip: 'Skip This Step', doIt: 'Do It', change: 'Change It', keep: 'Keep It' })
/** How often a merge that gets no answer is asked for. */
const ATTEMPTS = 3
const MAX_STAGES = 20

const stageOf = (...steps) => ({ steps: steps.map((step) => (typeof step === 'string' ? { name: step } : step)) })
const MERGE_STAGE = Object.freeze({ steps: [{ merge: true }] })
const times = (count, name) => Array.from({ length: count }, (_, i) => stageOf(name + i))
const stepsOf = (w, id) => w.task(id).procedure.stages.flatMap(({ steps }) => steps)
const stepAt = (w, id, at) => stepsOf(w, id)[at]
const standing = (w, id) => [w.task(id).status, stepsOf(w, id).map(({ status }) => status)]
const step = (w, id, at, action, more = {}) => w.own(id, W1.step, { taskId: id, stepId: stepAt(w, id, at).id, action, ...more })
const managerStep = (w, id, at, action, more = {}) => w.manage(P.own, W1.step, { taskId: id, stepId: stepAt(w, id, at).id, action, ...more })
const merges = (w) => w.closes.filter(({ payload }) => payload.merge).map(({ payload }) => payload)
const ends = (w) => w.closes.filter(({ payload }) => !payload.merge).map(({ payload }) => payload)
const quiet = (w) => w.quiet()
/** The session the board opened for the step `at` of `id` hands it in. */
const handsIn = (w, id, at) => w.handsIn(id, stepAt(w, id, at).name)
/** The owner answers their one open card. */
async function answers(w, label) {
  const cards = w.questions()
  assert.equal(cards.length, 1, 'the owner has one card: ' + json(cards))
  await w.answers(cards[0], label)
}
/** The manager wants the step `at` left out, and the owner lets it. */
async function leftOut(w, id, at) {
  accepted(await managerStep(w, id, at, 'skip', { note: 'fbtest it can go' }))
  await answers(w, CARD.skip)
}
/**
 * A task as `accepting` gives it whose merge step, at 2, opened while its target was not connected: a step on that target ends only while it is, so the
 * owner let the one before the merge be left out.
 */
async function awayAtMerge(t, options) {
  const { w, id, ...rest } = await accepting(t, [stageOf('Check'), ...THEN], { ...options, before: async (w, id) => accepted(await managerStep(w, id, 1, 'skip', { note: 'fbtest it can go' })) })
  await w.connect(false)
  await answers(w, CARD.skip)
  assert.deepEqual([standing(w, id), w.startsOf(id, 'Check')], [[S.inProgress, [STEP.done, STEP.skipped, STEP.inProgress, STEP.pending]], []], 'precondition: the merge is due')
  return { w, id, ...rest }
}
const throwing = () => { throw new Error('fbtest: no answer') }

/** A board whose core also archives the session of a task that its manager or the board ends; `archived()`: the tasks whose session either way archived. */
async function board(t, options) {
  const w = await drivenBoard(t, options)
  const ids = []
  w.instance.taskSessions.archiveTask = async (taskId) => { ids.push(taskId); return { ok: true, taskId, cleared: { pending: 0, continuation: false }, archive: { attempted: true, archived: true } } }
  return Object.assign(w, { archived: () => [...ids, ...w.taskCalls.archive.map(({ taskId }) => taskId)] })
}
/** A task of Own with its own session, on `procedure`; the board opens its steps in PLACE. */
async function start(w, procedure) {
  const { created: [{ id }] } = accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [work({ ...(procedure === undefined ? {} : { procedure: { name: 'fbtest inline', ...procedure } }) })] }), 'precondition: add')
  accepted(await w.act(P.own, W1.action.start, { taskId: id }), 'precondition: start')
  if (procedure !== undefined) { accepted(await w.ownStep(id, 'place', { place: PLACE }), 'precondition: place'); await quiet(w) }
  return id
}
/**
 * A board with a task of one stage, done by a work session in `repositories`' worktrees and accepted by the owner, that goes on with `after`. The
 * sessions of those steps work in no worktree, so that `entries` is what became of the first one's; `later`: in which one they do (plan.tree).
 */
async function accepting(t, after, { repositories: [first, ...others] = [REPO], later = () => undefined, before = () => {}, ...options } = {}) {
  const w = await board(t, { answer: () => MERGED, tree: (taskId) => (first === undefined ? undefined : made(taskId, first)), ...options })
  const id = await start(w, { stages: [stageOf('Build')], after })
  const session = w.on(id, 'Build')
  for (const repository of others) accepted(await w.port().attach({ taskId: id, stepId: stepAt(w, id, 0).id, targetId: TARGET.targetId, endpointEpoch: w.io.epoch, sessionId: session, worktree: made(id, repository) }), 'precondition: ' + repository)
  w.plan.tree = later
  await handsIn(w, id, 0)
  await before(w, id, session)
  await accept(w, id)
  await quiet(w)
  return { w, id, session }
}
/** A new, idle work session asks for the merge step `at` of `id`, as core does after a start. */
async function startOn(w, id, at) {
  const sessionId = 'session-fbtest-merger'
  await w.setWorker(sessionId, 'idle')
  return w.port().attach({ taskId: id, stepId: stepAt(w, id, at).id, targetId: TARGET.targetId, endpointEpoch: w.io.epoch, sessionId, worktree: made(id) })
}
/** What `taskId`'s manager is woken with in its next turns. */
const woken = async (w, id) => [...await w.projectTurn(P.own), ...await w.projectTurn(P.own)].filter(({ wake, text }) => wake && text.includes(id))

// ------------------------------------------------------------------------------------------------ the library and inline procedures

/** [label, the procedure's stages and after, the refusal's field: a whole one, or what it starts with]. */
const SHAPES = Object.freeze([
  ['one and one', [stageOf('A')], [stageOf('B')]],
  ['one and an empty after', [stageOf('A')], []],
  ['20 stages together', times(MAX_STAGES - 1, 'A'), [stageOf('B')]],
  ['21 stages together', times(MAX_STAGES - 1, 'A'), times(2, 'B'), /^(stages|after)/],
  ['none before, one after', [], [MERGE_STAGE]],
  ['none before, 20 after', [], times(MAX_STAGES, 'B')],
  ['none before, 21 after', [], times(MAX_STAGES + 1, 'B'), /^(stages|after)/],
  ['none at all', [], [], /^(stages|after)/],
  ['none before, no after', [], undefined, /^stages/],
  ['an after that is no list', [stageOf('A')], { steps: [] }, /^after/],
  ['an after stage without a step', [stageOf('A')], [{ steps: [] }], /^after\[0\]/],
  ['an after step without a name', [stageOf('A')], [stageOf('B'), stageOf('C', '')], /^after\[1\]\.steps\[1\]\.name$/],
  ['a named merge', [stageOf('A')], [stageOf('B'), stageOf({ merge: true, name: 'fbtest merge' }), stageOf('C')]],
  ['two merges', [stageOf('A')], [MERGE_STAGE, stageOf('B'), MERGE_STAGE]],
  ['a merge before the review', [stageOf('A'), MERGE_STAGE], [stageOf('B')], /^stages\[1\]\.steps\[0\]\.merge$/],
  ['a merge before the review, without an after', [MERGE_STAGE], undefined, /^stages\[0\]\.steps\[0\]\.merge$/],
  ['a merge behind another step of its stage', [stageOf('A')], [stageOf('B'), stageOf('C', { merge: true })], /^after\[1\]\.steps\[1\]\.merge$/],
  ['a merge in front of another step of its stage', [stageOf('A')], [stageOf({ merge: true }, 'C')], /^after\[0\]\.steps\[0\]\.merge$/],
  ['two merges in one stage', [stageOf('A')], [stageOf({ merge: true }, { merge: true })], /^after\[0\]\.steps\[[01]\]\.merge$/],
  ['a merge that is no boolean', [stageOf('A')], [stageOf({ merge: 'yes' })], /^after\[0\]\.steps\[0\]\.merge$/],
  ...[['instruction', 'fbtest how'], ['review', true], ['autoJudge', 'fbtest judge']].map(([field, value]) => ['a merge with ' + field, [stageOf('A')], [stageOf({ merge: true, [field]: value })], new RegExp('^after\\[0\\]\\.steps\\[0\\]\\.(merge|' + field + ')$')]),
])
/** Names and merges of a list of stages, as a create gave them and as the board answers them. */
const shapeOf = (stages) => stages?.map(({ steps }) => steps.map(({ name, merge }) => (merge ? [true, name ?? null] : name)))
/** The same, once an unnamed merge may have got the board's own name. */
const named = (stages, given) => shapeOf(stages)?.map((steps, i) => steps.map((value, j) => (Array.isArray(value) && Array.isArray(given[i][j]) && given[i][j][1] === null ? [true, null] : value)))

test('AFTER-BVA-01 taskboard_procedure create and the same inline in taskboard_add: what a procedure with `after` may hold, its refusals by field with nothing written, and the library\'s answer and list with `after` only when there is one', async (t) => {
  const w = await board(t)
  for (const [label, stages, after, field] of SHAPES) {
    const body = { name: next('shape'), stages, ...(after === undefined ? {} : { after }) }
    const before = w.revision()
    const created = await w.manage(P.own, TB2A.tool.procedure, { action: 'create', ...body })
    if (field !== undefined) {
      refused(created, W1.code.invalid, undefined, label)
      assert.match(String(created.field), field, label)
      const inline = refused(await w.manage(P.own, TB2A.tool.add, { tasks: [work({ procedure: body })] }), W1.code.invalid, undefined, label)
      assert.equal(inline.field, 'tasks[0].procedure.' + created.field, label)
      assert.equal(w.revision(), before, label + ': nothing written')
      continue
    }
    const { procedure } = accepted(created, label)
    const { procedures } = accepted(await w.manage(P.own, TB2A.tool.procedure, { action: 'list' }))
    const given = shapeOf(after)
    for (const item of [procedure, procedures.find(({ id }) => id === procedure.id)]) assert.deepEqual([shapeOf(item.stages), named(item.after ?? [], given)], [shapeOf(stages), given], label)
    const { created: [{ id }] } = accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [work({ procedure: body })] }), label)
    assert.deepEqual(named(w.task(id).procedure.stages, shapeOf([...stages, ...after])), shapeOf([...stages, ...after]), label)
    assert.equal((await card(w, id)).procedure.reviewAt, after.length ? stages.length : undefined, label)
  }
  const plain = accepted(await w.manage(P.own, TB2A.tool.procedure, { action: 'create', name: next('plain'), stages: [stageOf('A')] }))
  assert.equal(Object.hasOwn(plain.procedure, 'after'), false)
})

test('AFTER-DT-01 an update, by the tool and by the owner\'s route: the part left out stays, each part is checked with the other as it stands, and [] takes `after` away; an inline one of taskboard_update is held to the same', async (t) => {
  const w = await board(t)
  const create = async (stages, after) => accepted(await w.manage(P.own, TB2A.tool.procedure, { action: 'create', name: next('update'), stages, after })).procedure
  const byTool = ({ id, version }, fields) => w.manage(P.own, TB2A.tool.procedure, { action: 'update', id, expectedVersion: version, ...fields })
  const byRoute = ({ id, version }, fields) => w.ownerPost(ROUTE, { action: 'update', id, expectedVersion: version, ...fields })
  for (const [label, update] of [['the tool', byTool], ['the route', byRoute]]) {
    for (const [stages, after, fields, left, field] of [
      [['A'], ['B'], { name: next('renamed') }, [['A'], ['B']]],
      [['A'], ['B'], { stages: [stageOf('C')] }, [['C'], ['B']]],
      [['A'], ['B'], { after: [stageOf('C'), stageOf('D')] }, [['A'], ['C', 'D']]],
      [['A'], ['B'], { stages: [] }, [[], ['B']]],
      [['A'], ['B'], { after: [] }, [['A'], []]],
      [[], ['B'], { after: [] }, undefined, /^(stages|after)/],
      [['A'], ['B'], { after: times(MAX_STAGES, 'B') }, undefined, /^(stages|after)/],
      [['A'], ['B'], { stages: times(MAX_STAGES, 'A') }, undefined, /^(stages|after)/],
      [['A'], ['B'], { stages: [stageOf('C', { merge: true })] }, undefined, /^stages\[0\]\.steps\[1\]\.merge$/],
      [['A'], ['B'], { after: [stageOf('C', { merge: true })] }, undefined, /^after\[0\]\.steps\[1\]\.merge$/],
    ]) {
      const made = await create(stages.map((name) => stageOf(name)), after.map((name) => stageOf(name)))
      const before = w.revision()
      const out = await update(made, fields)
      const what = label + ': ' + json([stages, after, fields])
      if (left === undefined) {
        refused(out, W1.code.invalid, undefined, what)
        assert.match(String(out.field), field, what)
        assert.equal(w.revision(), before, what)
      } else assert.deepEqual([out.procedure?.stages, accepted(out, what).procedure.after ?? []].map((list) => list?.map(({ steps }) => steps[0].name)), left, what)
    }
  }
  const id = await start(w)
  const wrong = refused(await w.manage(P.own, W1.update, { id, procedure: { name: 'fbtest inline', stages: [stageOf('A')], after: [stageOf('B', { merge: true })] } }), W1.code.invalid)
  assert.match(wrong.field, /procedure\.after\[0\]\.steps\[1\]\.merge$/)
  accepted(await w.manage(P.own, W1.update, { id, procedure: { name: 'fbtest inline', stages: [stageOf('A')], after: [MERGE_STAGE] } }))
  assert.deepEqual([w.task(id).procedure.reviewAt, stepsOf(w, id).map(({ merge }) => merge === true)], [1, [false, true]])
})

// ------------------------------------------------------------------------------------------------ the task's copy and its acceptance

const VIEW_KEYS = Object.freeze(['complete', 'name', 'source', 'stage', 'stages'])
const viewOf = async (w, id) => { const { stage, complete, reviewAt, accepted: isAccepted, stages } = (await card(w, id)).procedure; return [stage, complete, reviewAt, isAccepted === true, stages.length] }

test('AFTER-ST-01 the task\'s view along the way: one copy of all stages with the number before the review; complete while the final review is to be filed or is pending, and when all is over', async (t) => {
  const w = await board(t)
  const { procedure: { id: procedure } } = accepted(await w.manage(P.own, TB2A.tool.procedure, { action: 'create', name: next('library'), stages: [stageOf('A'), stageOf('B')], after: [stageOf('C'), stageOf('D')] }))
  const { created: [{ id }] } = accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [work({ procedure })] }))
  accepted(await w.act(P.own, W1.action.start, { taskId: id }))
  assert.deepEqual(stepsOf(w, id).map(({ name, status }) => [name, status]), [['A', STEP.inProgress], ['B', STEP.pending], ['C', STEP.pending], ['D', STEP.pending]])
  assert.deepEqual(await viewOf(w, id), [0, false, 2, false, 4])
  refused(await w.manage(P.own, W1.update, { id, status: S.awaitingReview, review: { whatToReview: 'x', howToVerify: 'y' } }), CODE.incomplete)
  accepted(await w.ownStep(id, 'place', { place: PLACE }))
  await quiet(w)
  await handsIn(w, id, 0)
  assert.deepEqual(await viewOf(w, id), [1, false, 2, false, 4])
  await handsIn(w, id, 1)
  assert.deepEqual(await viewOf(w, id), [2, true, 2, false, 4], 'the review is to be filed')
  accepted(await w.manage(P.own, W1.update, { id, status: S.awaitingReview, review: { whatToReview: 'x', howToVerify: 'y' } }))
  assert.deepEqual([w.task(id).status, await viewOf(w, id)], [S.awaitingReview, [2, true, 2, false, 4]], 'the review is pending')
  await accept(w, id)
  await quiet(w)
  assert.deepEqual(await viewOf(w, id), [2, false, 2, true, 4])
  await handsIn(w, id, 2)
  assert.deepEqual(await viewOf(w, id), [3, false, 2, true, 4])
  await handsIn(w, id, 3)
  await quiet(w)
  const [, complete, ...rest] = await viewOf(w, id)
  assert.deepEqual([w.task(id).status, complete, rest], [S.done, true, [2, true, 4]], 'all is over')
})

for (const [who, notified, approve, looked = {}] of [
  ['the owner', [false], (w, id) => accept(w, id)],
  // Its own tool's answer tells it.
  ['its Project session, where the owner lets it finish tasks', [], async (w, id) => {
    accepted(await w.manage(P.own, W1.update, { id, status: S.awaitingReview, review: { whatToReview: 'fbtest what', howToVerify: 'fbtest how' } }))
    accepted(await w.finish(P.own, id))
  }],
  ['its Project session\'s pass of what the task handed in', [], async (w, id) => {
    accepted(await w.own(id, 'taskboard_submit_own', { taskId: id, review: { whatToReview: 'fbtest what', howToVerify: 'fbtest how' } }))
    accepted(await w.act(P.own, 'pass', { taskId: id, reviewId: w.task(id).review.id, checked: 'fbtest looked' }))
  }, { checked: 'fbtest looked' }],
]) {
  test('AFTER-DT-02 accepted by ' + who + ': the task goes on with its first step after the review, neither done nor archived, its work session and worktree kept; the board opens that step with a session of its own and wakes nobody for it, and its manager gets a note of the owner\'s decision', async (t) => {
    const w = await board(t)
    const id = await start(w, { stages: [stageOf('Build')], after: [stageOf('Check'), stageOf('Tell')] })
    const builder = w.on(id, 'Build')
    await handsIn(w, id, 0)
    await w.taskTurn(id)
    await w.projectTurn(P.own)
    const calls = w.bridgeCalls.length
    await approve(w, id)
    await quiet(w)
    assert.deepEqual(standing(w, id), [S.inProgress, [STEP.done, STEP.inProgress, STEP.pending]])
    const view = await card(w, id)
    assert.deepEqual([view.procedure.accepted, view.approvedReview], [true, { whatToReview: 'fbtest what', howToVerify: 'fbtest how', ...looked }])
    assert.deepEqual(new Map(view.sessions.map(({ sessionId, stepId }) => [sessionId, stepId])), new Map([[builder, null], [w.on(id, 'Check'), stepAt(w, id, 1).id]]))
    assert.deepEqual([w.startsOf(id, 'Check').length, w.startsOf(id, 'Tell').length], [1, 0])
    assert.deepEqual([w.archived(), w.bridgeCalls.slice(calls).filter(({ method }) => ['session_release', CLOSE].includes(method)), entries(w)], [[], [], [entry(id)]])
    const notes = (await w.projectTurn(P.own)).filter(({ text }) => text.includes(id))
    assert.deepEqual(notes.map(({ wake }) => wake), notified, json(notes.map(({ text }) => text)))
    assert.deepEqual(await w.wokenWith(id), [], 'the step is the board\'s')
  })
}

test('AFTER-ST-03 a result the owner had on their card was replaced, so the next one is theirs again; once they accept it and the task goes on, nothing keeps its later results with them', async (t) => {
  const w = await board(t)
  const id = await start(w, { stages: [stageOf('Build')], after: [stageOf('Tell')] })
  await handsIn(w, id, 0)
  const submit = async () => accepted(await w.own(id, 'taskboard_submit_own', { taskId: id, review: { whatToReview: 'fbtest what', howToVerify: 'fbtest how' } }))
  const askOwner = async () => accepted(await w.act(P.own, 'ask_owner', { taskId: id, reviewId: w.task(id).review.id, checked: 'fbtest looked' }))
  await submit()
  await askOwner()
  await submit()
  assert.equal(w.task(id).ownerDecides, true, 'precondition: the next result comes back to the owner')
  await askOwner()
  const { version, review } = w.task(id)
  accepted(await w.ownerPost(APPROVE, { taskId: id, expectedVersion: version, reviewId: review.id }))
  await quiet(w)
  assert.deepEqual(standing(w, id), [S.inProgress, [STEP.done, STEP.inProgress]])
  assert.equal(w.task(id).ownerDecides, undefined)
})

test('AFTER-ST-02 the steps after the acceptance are steps as any other: one has a session of its own, waits with the task and goes on by itself, and has the owner\'s review of its own; only then the next opens', async (t) => {
  const { w, id } = await accepting(t, [stageOf({ name: 'Check', review: true }), stageOf('Tell')])
  const checker = w.on(id, 'Check')
  await w.ends(checker, 'Not done: fbtest not before tonight')
  accepted(await managerStep(w, id, 1, 'block', { block: { reason: 'fbtest later', hook: { kind: 'time', at: Date.now() + 3_600_000 } } }))
  assert.deepEqual(standing(w, id), [S.blocked, [STEP.done, STEP.blocked, STEP.pending]])
  await w.clock.pass(3_600_000)
  await quiet(w)
  assert.deepEqual([standing(w, id), w.on(id, 'Check'), w.io.workers.get(checker)], [[S.inProgress, [STEP.done, STEP.inProgress, STEP.pending]], checker, 'running'])
  await handsIn(w, id, 1)
  assert.deepEqual([standing(w, id), w.startsOf(id, 'Tell').length], [[S.awaitingReview, [STEP.done, STEP.review, STEP.pending]], 0])
  accepted(await w.ownerPost(APPROVE, { taskId: id, expectedVersion: w.task(id).version, reviewId: stepAt(w, id, 1).review_record.id }))
  await quiet(w)
  assert.deepEqual([standing(w, id), w.startsOf(id, 'Tell').length], [[S.inProgress, [STEP.done, STEP.done, STEP.inProgress]], 1])
})

test('AFTER-EP-01 a procedure of `after` alone: until it is accepted the task is like one without a procedure, its work session on no step; then the steps follow', async (t) => {
  const w = await board(t, { answer: () => MERGED })
  const id = await start(w, { stages: [], after: [MERGE_STAGE] })
  assert.deepEqual([w.task(id).status, await viewOf(w, id)], [S.inProgress, [0, true, 0, false, 1]])
  await working(w, id)
  await accept(w, id)
  await quiet(w)
  assert.deepEqual([merges(w).length, standing(w, id), entries(w)], [1, [S.done, [STEP.done]], []])
})

test('AFTER-EP-02 control: a procedure without `after` has no reviewAt and no accepted, and its acceptance is the end of the task, unmerged', async (t) => {
  const w = await board(t)
  const id = await start(w, { stages: [stageOf('Build')] })
  await handsIn(w, id, 0)
  await accept(w, id)
  await quiet(w)
  const view = await card(w, id)
  assert.deepEqual([view.status, Object.keys(view.procedure).toSorted(), view.procedure.complete], [S.done, VIEW_KEYS, true])
  assert.deepEqual([merges(w), ends(w).length, entries(w)], [[], 1, [unmerged(id)]])
})

// ------------------------------------------------------------------------------------------------ the merge step

const THEN = Object.freeze([MERGE_STAGE, stageOf('Tell')])

for (const [label, answer] of [['merged', MERGED], ['nothing to merge', { ok: true, state: 'nothing' }], ['the worktree gone', { ok: true, state: 'gone' }]]) {
  test('MSTEP-DT-01 the merge step, ' + label + ': the board asks once with merge true and the task\'s title, the entry goes, the step is done and the next one opens with a session of its own, and nobody is woken', async (t) => {
    const { w, id } = await accepting(t, THEN, { answer: () => answer })
    assert.deepEqual(w.closes, [{
      operations: [CLOSE], target: { targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch },
      payload: { repository: REPO, worktree: id, merge: true, message: w.task(id).title },
    }])
    assert.deepEqual([standing(w, id), entries(w)], [[S.inProgress, [STEP.done, STEP.done, STEP.inProgress]], []])
    assert.deepEqual([w.startsOf(id, 'Tell').length, await woken(w, id), await w.wokenWith(id)], [1, [], []])
  })
}

test('MSTEP-DT-02 a task without a worktree: the merge step is simply done; with two, both are merged, and one that is not holds the step, whose redo asks for that one alone', async (t) => {
  const none = await accepting(t, THEN, { repositories: [] })
  assert.deepEqual([none.w.closes, standing(none.w, none.id)], [[], [S.inProgress, [STEP.done, STEP.done, STEP.inProgress]]])
  const both = await accepting(t, THEN, { repositories: [REPO, OTHER_REPO] })
  assert.deepEqual([merges(both.w).map(({ repository }) => repository).toSorted(), entries(both.w), standing(both.w, both.id)[1]], [[OTHER_REPO, REPO], [], [STEP.done, STEP.done, STEP.inProgress]])
  const { w, id } = await accepting(t, THEN, { repositories: [REPO, OTHER_REPO], answer: ({ repository }) => (repository === REPO ? MERGED : kept('conflict')) })
  assert.deepEqual([standing(w, id), entries(w).map(({ repository }) => repository)], [[S.blocked, [STEP.done, STEP.blocked, STEP.pending]], [OTHER_REPO]])
  w.plan.answer = () => MERGED
  accepted(await managerStep(w, id, 1, 'redo'))
  await quiet(w)
  assert.deepEqual([merges(w).slice(2).map(({ repository }) => repository), entries(w), standing(w, id)[1]], [[OTHER_REPO], [], [STEP.done, STEP.done, STEP.inProgress]])
})

for (const [label, answer, reason] of [
  ['a conflict', () => kept('conflict', { path: made('x').path }), /conflict/i],
  ['the owner\'s open changes in the way', () => kept('checkout'), /changes/i],
  ['Git could not do it', () => ({ ok: false, code: 'conflict', message: 'fbtest: index.lock' }), /index\.lock/],
]) {
  test('MSTEP-ST-01 ' + label + ': the step and its task are blocked with the reason, the next one waits, the work stays; the manager is asked with both ways on, and again after each turn that settled nothing, three times in all; redo asks the target again and, merged, the task goes on', async (t) => {
    const { w, id } = await accepting(t, THEN, { answer })
    assert.deepEqual([standing(w, id), merges(w).length, entries(w).length], [[S.blocked, [STEP.done, STEP.blocked, STEP.pending]], 1, 1])
    const { block } = stepAt(w, id, 1)
    assert.ok(block.id, json(block))
    assert.match(block.reason, reason)
    const told = await woken(w, id)
    assert.equal(told.length, 2, json(told.map(({ text }) => text)))
    for (const { text } of told) {
      for (const words of [id, MERGE, WITHOUT]) assert.ok(text.includes(words), words + ' in ' + text)
      assert.match(text, reason)
    }
    for (let more = 0; more < 3; more += 1) await quiet(w)
    assert.deepEqual([merges(w).length, (await woken(w, id)).length], [1, 1], 'not by itself, and told the third time')
    accepted(await managerStep(w, id, 1, 'redo'))
    await quiet(w)
    assert.deepEqual([merges(w).length, stepAt(w, id, 1).status, (await woken(w, id)).length], [2, STEP.blocked, 2], 'no better: asked anew')
    w.plan.answer = () => MERGED
    accepted(await managerStep(w, id, 1, 'redo'))
    await quiet(w)
    assert.deepEqual([merges(w).length, standing(w, id), entries(w)], [3, [S.inProgress, [STEP.done, STEP.done, STEP.inProgress]], []])
  })
}

test('MSTEP-ST-02 a blocked merge that the owner lets its manager leave out: the next step opens and the work stays on its branch; at the end of the task its worktree is ended without a merge, and it is listed as unmerged', async (t) => {
  const { w, id } = await accepting(t, THEN, { answer: ({ merge }) => (merge ? kept('conflict') : kept()) })
  await leftOut(w, id, 1)
  assert.deepEqual([standing(w, id), entries(w).length, ends(w)], [[S.inProgress, [STEP.done, STEP.skipped, STEP.inProgress]], 1, []])
  await handsIn(w, id, 2)
  await quiet(w)
  assert.equal(w.task(id).status, S.done)
  assert.deepEqual([merges(w).length, ends(w), entries(w)], [1, [{ repository: REPO, worktree: id, merge: false, message: w.task(id).title }], [unmerged(id)]])
})

test('MSTEP-ST-03 its target is not connected when the step opens: nothing is sent and nobody is woken for it, and the step runs once when the target is back, at whatever address', async (t) => {
  const { w, id } = await awayAtMerge(t)
  assert.deepEqual(w.closes, [])
  assert.deepEqual([await notices(w, P.own), await w.wokenWith(id)], [[], []])
  w.io.epoch = 'epoch-fbtest-after-back'
  await w.connect(true)
  await quiet(w)
  assert.deepEqual([w.closes.map(({ target, payload }) => [target.endpointEpoch, payload.merge]), standing(w, id)[1]], [[['epoch-fbtest-after-back', true]], [STEP.done, STEP.skipped, STEP.done, STEP.inProgress]])
})

for (const answered of [0, 3, 2]) {
  test('MSTEP-BVA-01 the target ' + (answered ? 'answers the ' + answered + '. time only: the step is done as by a first answer' : 'does not answer three times, 30 seconds apart: the step is blocked, its manager asked, and a redo has its three again'), async (t) => {
    let calls = 0
    const { w, id } = await accepting(t, THEN, { answer: () => { calls += 1; return calls === answered ? MERGED : throwing() } })
    for (let asked = 1; asked <= (answered || ATTEMPTS); asked += 1) {
      assert.equal(merges(w).length, asked, 'asked again no sooner than ' + APART_MS + ' ms later')
      if (asked === (answered || ATTEMPTS)) break
      assert.equal(stepAt(w, id, 1).status, STEP.inProgress, 'after ' + asked)
      await w.clock.pass(APART_MS)
      await quiet(w)
    }
    if (answered) { assert.deepEqual([standing(w, id)[1], await woken(w, id)], [[STEP.done, STEP.done, STEP.inProgress], []]); return }
    assert.deepEqual(standing(w, id), [S.blocked, [STEP.done, STEP.blocked, STEP.pending]])
    assert.ok(stepAt(w, id, 1).block.reason)
    assert.equal((await woken(w, id)).length, 2)
    await w.clock.pass(APART_MS)
    assert.equal(merges(w).length, ATTEMPTS)
    accepted(await managerStep(w, id, 1, 'redo'))
    await quiet(w)
    assert.deepEqual([merges(w).length, stepAt(w, id, 1).status], [ATTEMPTS + 1, STEP.inProgress])
  })
}

for (const state of ['running', 'waiting']) {
  test('MSTEP-DT-03 a work session of the task is still ' + state + ', on no step: the merge waits for it, and runs once when it is idle', async (t) => {
    const { w, id, session } = await accepting(t, [stageOf('Check'), ...THEN])
    await w.setWorker(session, state)
    await handsIn(w, id, 1)
    assert.equal(w.io.workers.get(session), state, 'precondition: nobody stopped it')
    assert.deepEqual([w.closes, stepAt(w, id, 2).status], [[], STEP.inProgress])
    await w.setWorker(session, 'idle')
    await quiet(w)
    assert.deepEqual([merges(w).length, standing(w, id)[1]], [1, [STEP.done, STEP.done, STEP.done, STEP.inProgress]])
  })
}

for (const [who, stop, goOn] of [
  ['the owner', (w, id) => w.taskTurn(id, W1.outcome.stopped), (w, id) => w.ownerSays(id)],
  ['its manager', async (w, id) => accepted(await w.act(P.own, W1.action.stop, { taskId: id })), async (w, id) => accepted(await w.act(P.own, W1.action.resume, { taskId: id }))],
]) {
  test('MSTEP-ST-04 the task stopped by ' + who + ' before its merge: nothing is merged while it is stopped; it is once the task goes on', async (t) => {
    const { w, id } = await awayAtMerge(t)
    await stop(w, id)
    await w.connect(true)
    for (let more = 0; more < 2; more += 1) await quiet(w)
    assert.deepEqual([w.closes, stepAt(w, id, 2).status], [[], STEP.inProgress], 'stopped')
    await goOn(w, id)
    await quiet(w)
    assert.deepEqual([merges(w).length, stepAt(w, id, 2).status], [1, STEP.done])
  })
}

test('MSTEP-DT-04 who may touch a merge step, waiting for its target or blocked: attach, done and block are refused to everybody, and redo to the task\'s own session, with nothing written; the manager may redo it, and whoever wants it skipped has the owner asked', async (t) => {
  const block = { reason: 'fbtest later', hook: { kind: 'time', at: Date.now() + 3_600_000 } }
  for (const state of [STEP.inProgress, STEP.blocked]) {
    const fresh = async () => {
      const plan = { answer: () => kept('conflict') }
      if (state === STEP.inProgress) return awayAtMerge(t, plan)
      const made = await accepting(t, [stageOf('Check'), ...THEN], plan)
      await handsIn(made.w, made.id, 1)
      assert.equal(stepAt(made.w, made.id, 2).status, state, 'precondition')
      return made
    }
    const { w, id } = await fresh()
    const nothing = async (label, call, code) => {
      const before = json(w.doc())
      const out = await call()
      if (code === undefined) assert.equal(out?.ok, false, state + ', ' + label + ': ' + json(out))
      else refused(out, code, undefined, state + ', ' + label)
      assert.equal(json(w.doc()), before, state + ', ' + label)
    }
    // A work session cannot be started on a target that is away at all.
    if (state === STEP.blocked) await nothing('attach', () => startOn(w, id, 2), CODE.notOpen)
    await nothing('done by the task', () => step(w, id, 2, 'done')) // its code: MSTEP-DT-05
    await nothing('done by its manager', () => managerStep(w, id, 2, 'done'), W1.code.invalid)
    for (const [who, by] of [['the task', step], ['its manager', managerStep]]) await nothing('block by ' + who, () => by(w, id, 2, 'block', { block }), CODE.notOpen)
    await nothing('redo by the task', () => step(w, id, 2, 'redo'), CODE.byBoard)
    accepted(await managerStep(w, id, 2, 'redo'), state + ', redo by its manager')
    await quiet(w)
    assert.equal(stepAt(w, id, 2).status, state)
    for (const [who, by, answer] of [['the task', step, CARD.doIt], ['its manager', managerStep, CARD.skip]]) {
      accepted(await by(w, id, 2, 'skip', { note: 'fbtest it can go' }), state + ', skip by ' + who)
      assert.equal(stepAt(w, id, 2).status, state, state + ', ' + who + ': not before the owner lets it')
      await answers(w, answer)
    }
    assert.deepEqual(standing(w, id)[1].slice(2), [STEP.skipped, STEP.inProgress], state)
    await w.connect(true)
    await quiet(w)
    assert.equal(merges(w).length, state === STEP.blocked ? 2 : 0, 'a skipped merge is never run')
  }
})

test('MSTEP-DT-05 `done` of a merge step by the task\'s own session is refused as that of any step the board did not hand over to it', async (t) => {
  const { w, id } = await accepting(t, THEN, { answer: () => kept('conflict') })
  refused(await step(w, id, 1, 'done'), CODE.byBoard)
})

test('MSTEP-ST-05 while the merge is on its way no work session gets the step; skipped by the owner meanwhile, it stays skipped whatever the answer is, and the task goes on', async (t) => {
  for (const answer of [MERGED, kept('conflict')]) {
    const gate = Promise.withResolvers()
    const { w, id } = await accepting(t, THEN, { answer: () => gate.promise })
    assert.deepEqual([merges(w).length, stepAt(w, id, 1).status], [1, STEP.inProgress], 'precondition: on its way')
    refused(await startOn(w, id, 1), CODE.notOpen)
    await leftOut(w, id, 1)
    gate.resolve(answer)
    await quiet(w)
    assert.deepEqual([standing(w, id), merges(w).length], [[S.inProgress, [STEP.done, STEP.skipped, STEP.inProgress]], 1], json(answer))
  }
})

for (const [who, by] of [['the task\'s session', step], ['its manager', managerStep]]) {
  test('MSTEP-ST-06 ' + who + ' asks to leave the merge step out while the merge is on its way, and the target answers that it merged before the owner does: the step is done, the card is over, and the task goes on', async (t) => {
    const gate = Promise.withResolvers()
    const { w, id } = await accepting(t, THEN, { answer: () => gate.promise })
    assert.deepEqual([merges(w).length, stepAt(w, id, 1).status], [1, STEP.inProgress], 'precondition: on its way')
    accepted(await by(w, id, 1, 'skip', { note: 'fbtest it can go' }))
    await quiet(w)
    assert.deepEqual([w.questions().map(({ question }) => question.options.map(({ label }) => label)), stepAt(w, id, 1).status], [[[CARD.skip, CARD.doIt]], STEP.inProgress], 'the owner is asked')
    gate.resolve(MERGED)
    await quiet(w)
    assert.deepEqual([standing(w, id), w.questions(), merges(w).length, w.startsOf(id, 'Tell').length], [[S.inProgress, [STEP.done, STEP.done, STEP.inProgress]], [], 1, 1])
  })
}

// ------------------------------------------------------------------------------------------------ the end of the task

test('END-ST-01 after the last step the task is done by itself, but not before its own session\'s turn is over: then its sessions are released, its session is archived, its manager is woken once, and what waited for it goes on', async (t) => {
  const { w, id, session } = await accepting(t, THEN, { before: async (w, id) => accepted(await waits(w, T1.own2, [id])) })
  assert.equal(isWaiting(w.task(T1.own2)), true, 'merged, and not done yet')
  await woken(w, id)
  const teller = w.on(id, 'Tell')
  await w.taskTurn(id, W1.outcome.completed, async () => {
    await handsIn(w, id, 2)
    for (let more = 0; more < 3; more += 1) await quiet(w)
    assert.deepEqual([w.task(id).status, w.archived(), isWaiting(w.task(T1.own2))], [S.inProgress, [], true], 'its turn goes on')
  })
  await quiet(w)
  assert.deepEqual([w.task(id).status, (await card(w, id)).sessions, w.archived()], [S.done, [], [id]])
  assert.deepEqual(w.bridgeCalls.filter(({ method }) => method === 'session_release').map(({ payload }) => payload.sessionId).toSorted(), [session, teller].toSorted())
  assert.deepEqual([isWaiting(w.task(T1.own2)), w.task(T1.own2).block?.resolution?.kind, ends(w)], [false, 'dependency', []])
  const told = (await woken(w, id)).filter(({ text }) => text.includes(w.task(id).title))
  assert.equal(told.filter(({ text }) => /done/.test(text)).length, 1, json(told.map(({ text }) => text)))
  assert.deepEqual(w.task(id).approvedReview, { whatToReview: 'fbtest what', howToVerify: 'fbtest how' })
})

test('END-ST-02 a merge as the last step ends the task too, without a word of its session; a skipped one as well', async (t) => {
  for (const [answer, last, left] of [[MERGED, STEP.done, 0], [kept('conflict'), STEP.skipped, 1]]) {
    const { w, id } = await accepting(t, [MERGE_STAGE], { answer: ({ merge }) => (merge ? answer : kept()) })
    if (last === STEP.skipped) { await leftOut(w, id, 1); await quiet(w) }
    assert.deepEqual([standing(w, id), entries(w).length], [[S.done, [STEP.done, last]], left])
  }
})

test('END-ST-03 what a step after the merge changed is ended without a merge: the task is done and unmerged, and who waits for it goes on waiting', async (t) => {
  const { w, id } = await accepting(t, THEN, { later: made, answer: ({ merge }) => (merge ? MERGED : kept()), before: async (w, id) => accepted(await waits(w, T1.own2, [id])) })
  assert.deepEqual(entries(w), [entry(id)], 'precondition: the step after the merge has a worktree of its own')
  await handsIn(w, id, 2)
  await quiet(w)
  assert.deepEqual([w.task(id).status, merges(w).length, ends(w).length, entries(w), isWaiting(w.task(T1.own2))], [S.done, 1, 1, [unmerged(id)], true])
  assert.equal((await notices(w, P.own)).filter(({ text }) => text.includes(T1.own2)).length, 2)
})

test('END-ST-04 a restart while the merge is due, and one while the end is: each is carried on after the load, once', async (t) => {
  const due = await awayAtMerge(t)
  await due.w.unload()
  due.w.io.connected = true
  await due.w.reload(false)
  await quiet(due.w)
  assert.deepEqual([merges(due.w).length, standing(due.w, due.id)[1]], [1, [STEP.done, STEP.skipped, STEP.done, STEP.inProgress]])

  const { w, id } = await accepting(t, THEN)
  await w.taskTurn(id, W1.outcome.completed, async () => {
    await handsIn(w, id, 2)
    await w.unload()
    assert.equal(w.task(id).status, S.inProgress, 'precondition: its turn was not over')
  })
  await w.reload(false)
  for (let more = 0; more < 2; more += 1) await quiet(w)
  assert.deepEqual([w.task(id).status, w.archived(), merges(w).length], [S.done, [id], 1])
  assert.equal((await woken(w, id)).filter(({ text }) => /done/.test(text)).length, 1)
})

for (const isAway of [false, true]) {
  test('END-ST-05 dropped after the acceptance, its merge ' + (isAway ? 'waiting for its target' : 'blocked') + ': it ends as any dropped task, its worktree ended once and never merged', async (t) => {
    // No more answers once it asks over and over, so that a board that does fails here and does not hang.
    let ended = 0
    const answer = ({ merge }) => (merge ? kept('conflict') : (ended += 1) > ATTEMPTS + 1 ? new Promise(() => {}) : kept())
    const { w, id } = await (isAway ? awayAtMerge(t, { answer }) : accepting(t, [stageOf('Check'), ...THEN], { answer }))
    if (!isAway) await handsIn(w, id, 1)
    await drop(w, id)
    await w.connect(true)
    await quiet(w)
    assert.deepEqual([w.task(id).status, merges(w).length, ends(w).length, entries(w)], [S.dropped, isAway ? 0 : 1, 1, []])
    assert.ok(activity(w, id).some((text) => text.includes(branchOf(id))))
  })
}

// ------------------------------------------------------------------------------------------------ what was accepted stays as it was

test('KEEP-DT-01 redo by the side of the review: before the acceptance a step of `after` is not open, after it one of before the review is not; a step of `after` that is done is redone, and those behind it wait again', async (t) => {
  const w = await board(t)
  const id = await start(w, { stages: [stageOf('A'), stageOf('B')], after: [stageOf('C'), stageOf('D')] })
  const refusedAs = async (by, at) => {
    const before = json(w.doc())
    refused(await by(w, id, at, 'redo'), CODE.notOpen, undefined, w.task(id).status + ', step ' + at)
    assert.equal(json(w.doc()), before)
  }
  for (const by of [step, managerStep]) await refusedAs(by, 2)
  await handsIn(w, id, 0)
  await handsIn(w, id, 1)
  for (const by of [step, managerStep]) await refusedAs(by, 2)
  accepted(await managerStep(w, id, 0, 'redo'), 'control: a step of before the review, not accepted yet')
  await quiet(w)
  await handsIn(w, id, 0)
  await handsIn(w, id, 1)
  await accept(w, id)
  await quiet(w)
  for (const by of [step, managerStep]) for (const at of [0, 1]) await refusedAs(by, at)
  await handsIn(w, id, 2)
  assert.deepEqual(standing(w, id)[1], [STEP.done, STEP.done, STEP.done, STEP.inProgress], 'precondition')
  accepted(await managerStep(w, id, 2, 'redo'))
  assert.deepEqual(standing(w, id), [S.inProgress, [STEP.done, STEP.done, STEP.inProgress, STEP.pending]])
})

test('KEEP-DT-02 revise: before the acceptance either part, what is left out stays; after it `stages` is refused and `after` replaces what follows the current stage; what takes steps away is the owner\'s to let, on either side', async (t) => {
  const w = await board(t)
  const id = await start(w, { stages: [stageOf('A'), stageOf('B')], after: [stageOf('C')] })
  const revise = (fields) => w.manage(P.own, W1.step, { taskId: id, action: 'revise', ...fields })
  const names = () => [stepsOf(w, id).map(({ name }) => name), w.task(id).procedure.reviewAt]
  for (const [fields, left] of [
    [{ stages: [stageOf('X'), stageOf('Y')] }, [['A', 'X', 'Y', 'C'], 3]],
    [{ after: [stageOf('D'), stageOf('E')] }, [['A', 'X', 'Y', 'D', 'E'], 3]],
    [{ stages: [stageOf('B')], after: [stageOf('C'), stageOf('D')] }, [['A', 'B', 'C', 'D'], 2]],
  ]) {
    const before = names()
    accepted(await revise(fields), json(fields))
    assert.deepEqual(names(), before, json(fields) + ': not before the owner lets it')
    await answers(w, CARD.change)
    assert.deepEqual(names(), left, json(fields))
  }
  const nothing = async (fields, field, code = W1.code.invalid) => {
    const before = json(w.doc())
    const out = refused(await revise(fields), code, undefined, json(fields))
    if (field) assert.match(String(out.field), field, json(fields))
    assert.equal(json(w.doc()), before, json(fields))
  }
  await nothing({ stages: [MERGE_STAGE] }, /^stages\[0\]\.steps\[0\]\.merge$/)
  await nothing({ after: times(MAX_STAGES, 'Z') }, /^(stages|after)/)
  await handsIn(w, id, 0)
  await handsIn(w, id, 1)
  await accept(w, id)
  await quiet(w)
  for (const fields of [{ stages: [stageOf('X')] }, { stages: [stageOf('X')], after: [stageOf('Y')] }]) {
    const before = json(w.doc())
    assert.equal((await revise(fields)).ok, false, json(fields))
    assert.equal(json(w.doc()), before, json(fields))
  }
  accepted(await revise({ after: [stageOf('E'), MERGE_STAGE] }))
  await answers(w, CARD.change)
  assert.deepEqual([names()[0].slice(0, 4), stepsOf(w, id).map(({ merge }) => merge === true), names()[1]], [['A', 'B', 'C', 'E'], [false, false, false, false, true], 2])
  accepted(await revise({ after: [] }))
  await answers(w, CARD.change)
  await handsIn(w, id, 2)
  await quiet(w)
  assert.deepEqual(standing(w, id), [S.done, [STEP.done, STEP.done, STEP.done]])
})

test('KEEP-DT-03 revise of what follows the acceptance, before it and after it: one that takes a step of it away asks the owner first, marked for their review or not, and "Keep It" leaves all of it; one that only adds is made at once', async (t) => {
  for (const review of [true, false]) {
    const w = await board(t, { answer: () => MERGED })
    const last = stageOf({ name: 'C', review })
    const id = await start(w, { stages: [stageOf('A')], after: [stageOf('B'), last] })
    const revise = (change) => w.manage(P.own, W1.step, { taskId: id, action: 'revise', ...change })
    const names = () => stepsOf(w, id).map(({ name }) => name)
    const asks = async (label, { without, adds, left }) => {
      const before = names()
      for (const after of without) {
        accepted(await revise({ after }), label)
        assert.deepEqual(names(), before, label + ': not before the owner lets it')
        await answers(w, CARD.keep)
        assert.deepEqual(names(), before, label + ': kept')
      }
      accepted(await revise({ after: adds }), label)
      assert.deepEqual([names(), w.questions()], [left, []], label + ': added')
    }
    const marked = ', marked: ' + review
    await asks('before the acceptance' + marked, { without: [[], [stageOf('D')], [stageOf('B')]], adds: [stageOf('B'), last, stageOf('D')], left: ['A', 'B', 'C', 'D'] })
    await handsIn(w, id, 0)
    await accept(w, id)
    await quiet(w)
    await asks('after the acceptance' + marked, { without: [[], [stageOf('D')]], adds: [last, stageOf('D'), MERGE_STAGE], left: ['A', 'B', 'C', 'D', 'Merge'] })
  }
})

test('KEEP-ST-01 a done task that is reopened: its acceptance is taken back, the steps of `after` wait, and after a new final review they run again', async (t) => {
  const { w, id } = await accepting(t, [MERGE_STAGE, stageOf('Tell')])
  await handsIn(w, id, 2)
  await quiet(w)
  assert.equal(w.task(id).status, S.done, 'precondition')
  await reopen(w, id)
  await quiet(w)
  const view = await card(w, id)
  assert.deepEqual([view.status === S.done, view.procedure.accepted === true, view.procedure.complete, stepsOf(w, id).slice(1).map(({ status }) => status)], [false, false, true, [STEP.pending, STEP.pending]])
  assert.equal(merges(w).length, 1, 'nothing merges before the next acceptance')
  refused(await managerStep(w, id, 1, 'redo'), CODE.notOpen)
  await accept(w, id)
  await quiet(w)
  assert.deepEqual([standing(w, id), (await card(w, id)).procedure.accepted], [[S.inProgress, [STEP.done, STEP.done, STEP.inProgress]], true])
})
