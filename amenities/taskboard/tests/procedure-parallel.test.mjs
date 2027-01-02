// Parallel procedure steps (the owner, m06828; docs/design/taskboard-procedure §0, oracle in system/constants/parallel.mjs):
// each step of the current stage that is somebody's to decide wakes them on its own entry (the instruction by why it is) and is managed on its
// own; the stage advances only when every step is done or skipped. Since 1.6.0 the board runs the steps (DESIGN §53): a step whose place nobody
// said ("unstaffed" in the row labels: in_progress with no session) and one whose session stopped without handing it in are due; they wake the
// task's own session, or the manager of a task without one. System rows on the real tools and the fake core; the scheduler seam is
// procedure-parallel-gap; the derived status table, step blocks and the unstaffed-step wake bound are procedure-steps.
import assert from 'node:assert/strict'
import { FIXTURE, PROCEDURE, ROUTE, SESSION_STATE, STATUS, OLD_GAP_MS } from './system/constants.mjs'
import { inputs, row, setWorker } from './system/cases.mjs'
import { assertHeading, assertNotNamed, assertStepEntry, entriesOfStep, entriesOfTask, finish, handIn, reviewStep, skip, staff, staffedBefore, stepsOf, stops, taskWith, wokenWith } from './system/procedures.mjs'
import { ask, stateIs } from './system/waiting.mjs'
import { json, sharedWorld } from './system/world.mjs'

const world = sharedWorld('tb-procedure-parallel')
const { status } = PROCEDURE
/** Test data: [Prep] → [A ‖ B] → [Z] (the parallel stage is stage index 1), its review variant and a three-way stage. */
const SPEC = [['Prep'], ['A', 'B'], ['Z']]
const REVIEW_SPEC = [['Prep'], [reviewStep('A'), 'B'], ['Z']]
const THREE_SPEC = [['Prep'], ['A', 'B', 'C'], ['Z']]
const STAGE = 1
const PREP = ['Prep', 'done']

// ---------------------------------------------------------------- steps and their sessions
/**
 * Who leads a row's task, and so how its steps get their sessions: its own session, which says where each runs, or its manager alone, as a task
 * of a release before 1.6.0 whose steps that release had staffed (§53.5).
 */
const LEADS = Object.freeze({ own: staff, manager: staffedBefore })
/** What a row does to one step; `waiting` and `stopped` leave that step's own session in that state. */
const OPS = Object.freeze({
  running: async () => {},
  waiting: (tb, id, n, { s }) => ask(tb, s),
  stopped: (tb, id, n) => stops(tb, id, n),
  review: (tb, id, n) => handIn(tb, id, n),
  done: (tb, id, n) => handIn(tb, id, n),
})
/** The state a step's session stands in after its op, for the ops that leave it there. */
const LEFT = Object.freeze({ running: SESSION_STATE.running, waiting: SESSION_STATE.waiting, stopped: SESSION_STATE.idle })
/** Runs `ops` ([name, op]) on a new task of `spec` led by `lead`; answers {id, staffed: {name: {op, s}}, mark}; `mark`: the notices so far once its first step is at work. */
async function built(tb, label, spec, ops, lead = LEADS.own) {
  const id = await taskWith(tb, label, spec)
  const staffed = {}
  let mark
  for (const [name, op] of ops) {
    const r = await lead(tb, id, name)
    mark ??= await tb.noticeMark()
    await OPS[op](tb, id, name, r)
    if (LEFT[op]) staffed[name] = { op, s: r.s }
  }
  return { id, staffed, mark }
}
/** Waits until each staffed step's session reads its op's state. */
async function settled(tb, { id, staffed }) {
  for (const [name, { op, s }] of Object.entries(staffed)) await tb.taskWhen(id, stateIs(s, LEFT[op]), 'step ' + name + '\'s session reads ' + LEFT[op])
}
const stoppedOf = (staffed, name) => (staffed[name]?.op === 'stopped' ? [staffed[name].s] : [])

// ---------------------------------------------------------------- §0 wakes per unit: one stop, rows (a)–(h)
/**
 * [label, spec, ops, the task's derived status, due steps]: the lead's rows (a)–(h); a sibling's running or waiting
 * session, its review or its finished step never silences a step that is handed over.
 */
const STEP_TABLE = Object.freeze([
  ['(a) A done, B unstaffed', SPEC, [PREP, ['A', 'done']], STATUS.inProgress, ['B']],
  ['(b) A done, B stopped', SPEC, [PREP, ['B', 'stopped'], ['A', 'done']], STATUS.inProgress, ['B']],
  ['(c) A running, B unstaffed', SPEC, [PREP, ['A', 'running']], STATUS.inProgress, ['B']],
  ['(d) A running, B stopped', SPEC, [PREP, ['A', 'running'], ['B', 'stopped']], STATUS.inProgress, ['B']],
  ['(e) A stopped, B unstaffed', SPEC, [PREP, ['A', 'stopped']], STATUS.inProgress, ['A', 'B']],
  ['(f) A running, B running', SPEC, [PREP, ['A', 'running'], ['B', 'running']], STATUS.inProgress, []],
  ['(g) A waiting, B unstaffed', SPEC, [PREP, ['A', 'waiting']], STATUS.blocked, ['B']],
  ['(h) A awaiting review, B unstaffed', REVIEW_SPEC, [PREP, ['A', 'review']], STATUS.awaitingReview, ['B']],
].map(([label, spec, ops, derived, due]) => Object.freeze({ label, spec, ops, derived, due })))
/** The tasks of the table, each settled at its derived status; answers [label, {r, id, staffed, before}] per row. */
async function table(tb, lead) {
  const rows = []
  for (const r of STEP_TABLE) rows.push([r.label, { r, ...(await built(tb, r.label, r.spec, r.ops, lead)) }])
  await inputs(rows, async (label, x) => {
    await settled(tb, x)
    x.before = await tb.taskWhen(x.id, (t) => t.status === x.r.derived, 'the derived status ' + x.r.derived)
  })
  await tb.quiet()
  return rows
}
const LABELS = STEP_TABLE.map((r) => r.label).join('; ')
const notDue = (x) => Object.keys(stepsOf(x.before)).filter((n) => !x.r.due.includes(n))

row(world, 'TBPS-DT-01', 'one stop, per step', '§0 at one settled stop over ' + STEP_TABLE.length + ' procedure tasks without a session of their own (' + LABELS + '): each task\'s derived status; ONE wake of their manager whose heading counts the tasks (R9); each due step its own entry (its status, its own sessions, the options of a manager, no sibling step or session); no other step named', async (tb) => {
  const cases = await table(tb, LEADS.manager)
  const mark = await tb.noticeMark()
  await tb.ownerTurn()
  const wakes = await tb.wakeBatches(mark)
  assert.equal(wakes.length, 1, 'one merged wake: ' + json(wakes.map((n) => n.text)))
  const [notice] = wakes
  assertHeading(notice, cases.filter(([, x]) => x.r.due.length > 0).length)
  await inputs(cases, async (label, x) => {
    assert.equal(entriesOfTask(notice, x.id).length, x.r.due.length, 'one entry per due step: ' + notice.text)
    for (const name of x.r.due) assertStepEntry(notice, x.before, name, stoppedOf(x.staffed, name))
    for (const name of notDue(x)) assertNotNamed(notice, x.before, name)
  })
})
row(world, 'TBPS-DT-04', 'own sessions, per step', '§53.3 over the same ' + STEP_TABLE.length + ' tasks (' + LABELS + '), each led by its own session: that session alone is woken, without a stop of Fishball\'s, for each due step on its own entry (the options by why it is handed over) and for no other step; the manager is not woken for any, not at its next stop either', async (tb) => {
  const cases = await table(tb, LEADS.own)
  await tb.ownerTurn()
  await inputs(cases, async (label, x) => {
    const woken = await wokenWith(tb, x.id)
    for (const name of x.r.due) {
      // The latest of its session's wakes that names the step: an earlier one told it of the step before its sibling changed.
      const notice = woken.findLast((record) => entriesOfStep(record, stepsOf(x.before)[name].id).length > 0)
      assert.ok(notice, name + ' wakes the task\'s session: ' + json(woken.map((n) => n.text)))
      assertStepEntry(notice, x.before, name, stoppedOf(x.staffed, name), { own: true })
    }
    for (const notice of woken) for (const name of notDue(x)) assertNotNamed(notice, x.before, name)
    assert.deepEqual((await tb.wakesOf(x.id, x.mark)).map((n) => n.text), [], 'the manager is not woken')
  })
})

// ---------------------------------------------------------------- persistence, handoff, the owner's Stop
row(world, 'TBPS-ST-01', '(a) persists until running', '§0, a task without its own session, A done and B unstaffed (in_progress, no session): a stop wakes its manager for B (one entry, its place not known); (updated, wake idle trigger) the next stop wakes B again as soon as Fishball is idle after that turn (a new key, well inside the old ' + OLD_GAP_MS + ' ms gap, the same entry); B at work: the next stop wakes nothing; its session stopped without handing it in: the next stop wakes B with that session', async (tb) => {
  const { id } = await built(tb, 'persist', SPEC, [PREP, ['A', 'done']], LEADS.manager)
  const gate = await tb.taskWhen(id, (t) => stepsOf(t).B.handed !== undefined, 'B is handed over')
  assert.deepEqual(stepsOf(gate).B.handed, { why: PROCEDURE.handed.place })
  await tb.quiet()
  const mark = await tb.noticeMark()
  await tb.ownerTurn()
  const [first] = await tb.wakesOf(id, mark)
  assert.ok(first, 'a wake for B')
  assertHeading(first, 1)
  assertStepEntry(first, gate, 'B')
  assertNotNamed(first, gate, 'A')
  await tb.turnNow()
  const wakes = await tb.wakesOf(id, mark)
  assert.equal(wakes.length, 2, 'the stop wakes as soon as Fishball is idle')
  assert.ok(wakes[1].dedupeKey !== first.dedupeKey && wakes[1].at - tb.endedAt < OLD_GAP_MS, 'a new key, no fixed wait after the turn: ' + (wakes[1].at - tb.endedAt) + ' ms')
  assertStepEntry(wakes[1], gate, 'B')
  const b = await staffedBefore(tb, id, 'B')
  await tb.taskWhen(id, stateIs(b.s, SESSION_STATE.running), 'B runs')
  await tb.quiet()
  let later = await tb.noticeMark()
  await tb.ownerTurn()
  assert.deepEqual((await tb.wakesOf(id, later)).map((n) => n.text), [], 'a running step no longer wakes')
  later = await tb.noticeMark()
  const { task: stopped } = await stops(tb, id, 'B')
  await tb.quiet()
  await tb.ownerTurn()
  const idle = (await tb.wakesOf(id, later)).at(-1)
  assert.ok(idle, 'B stopped wakes again')
  assertStepEntry(idle, stopped, 'B', [b.s])
})
row(world, 'TBPS-ST-02', '(e) handoff drops a step', '§0, a task without its own session, A\'s session stopped and B unstaffed: a stop wakes both (two entries of "1 task", R9); (updated, wake idle trigger) another turn during which A\'s session starts running: the wake as soon as Fishball is idle after it carries B\'s entry only', async (tb) => {
  const { id, staffed } = await built(tb, 'handoff', SPEC, [PREP, ['A', 'stopped']], LEADS.manager)
  await settled(tb, { id, staffed })
  const t = await tb.task(id)
  await tb.quiet()
  const mark = await tb.noticeMark()
  await tb.ownerTurn()
  const first = (await tb.wakesOf(id, mark)).at(-1)
  assert.ok(first, 'a wake for A and B')
  assertHeading(first, 1)
  assertStepEntry(first, t, 'A', [staffed.A.s])
  assertStepEntry(first, t, 'B')
  const before = (await tb.wakesOf(id, mark)).length
  await tb.whileTurnHeld(async () => {
    await setWorker(tb, staffed.A.s, { running: true })
    await tb.taskWhen(id, stateIs(staffed.A.s, SESSION_STATE.running), 'A runs')
    assert.equal((await tb.wakesOf(id, mark)).length, before, 'no wake mid-turn')
  })
  await tb.quiet()
  const wakes = await tb.wakesOf(id, mark)
  assert.equal(wakes.length, before + 1, 'the stop wakes as soon as Fishball is idle')
  assertHeading(wakes.at(-1), 1)
  assertStepEntry(wakes.at(-1), await tb.task(id), 'B')
  assertNotNamed(wakes.at(-1), t, 'A')
})
row(world, 'TBPS-ST-03', '(k) owner Stop', '§0, a task without its own session in a three-way stage (A running, B unstaffed, C\'s session stopped): the owner\'s Stop pauses the board; A\'s session stopping meanwhile wakes nothing; Resume wakes A, the newly stopped one; the next stop wakes all three in one notice (three entries)', async (tb) => {
  const { id, staffed } = await built(tb, 'paused', THREE_SPEC, [PREP, ['A', 'running'], ['C', 'stopped']], LEADS.manager)
  await settled(tb, { id, staffed })
  await tb.quiet()
  const mark = await tb.noticeMark()
  await tb.ownerStop()
  assert.ok((await tb.read()).paused, 'precondition: paused')
  await stops(tb, id, 'A', FIXTURE.reportText('A'))
  await tb.quiet()
  assert.deepEqual((await tb.wakesOf(id, mark)).map((n) => n.text), [], 'nothing wakes while paused')
  assert.equal((await tb.post(ROUTE.settings, { resume: true })).status, ROUTE.status.ok)
  const t = await tb.task(id)
  await tb.quiet()
  const resumed = await tb.wakesOf(id, mark)
  assert.equal(resumed.length, 1, 'only the newly stopped step wakes on Resume')
  assertStepEntry(resumed[0], t, 'A', [staffed.A.s])
  const stop = await tb.noticeMark()
  await tb.ownerTurn()
  const wakes = await tb.wakesOf(id, stop)
  assert.equal(wakes.length, 1, 'one wake at the next stop after Resume: ' + json(wakes.map((n) => n.text)))
  assertHeading(wakes[0], 1)
  assertStepEntry(wakes[0], t, 'A', [staffed.A.s])
  assertStepEntry(wakes[0], t, 'B')
  assertStepEntry(wakes[0], t, 'C', [staffed.C.s])
})

// ---------------------------------------------------------------- §0: the stage advances only when all are finished
const ACTS = Object.freeze({ done: finish, skip })
/** [label, [step, act, stage after]] — act done (handed in) / skip (the owner agrees); Z stays pending until the stage advances. */
const ADVANCE = Object.freeze([
  ['done, then done', [['A', 'done', STAGE], ['B', 'done', STAGE + 1]]],
  ['(i) done, then skip', [['A', 'done', STAGE], ['B', 'skip', STAGE + 1]]],
  ['skip, then done', [['B', 'skip', STAGE], ['A', 'done', STAGE + 1]]],
  ['skip, then skip', [['A', 'skip', STAGE], ['B', 'skip', STAGE + 1]]],
])
row(world, 'TBPS-ST-04', '(i) stage advance', '§0 on [Prep] → [A ‖ B] → [Z]: ' + ADVANCE.map(([l]) => l).join('; ') + ': after the first finished step the stage holds (the other step in_progress, Z pending); it advances (Z in_progress, v4) in the same commit only when both are done or skipped', async (tb) => {
  await inputs(ADVANCE, async (label, acts) => {
    const { id } = await built(tb, label, SPEC, [PREP])
    for (const [name, act, stage] of acts) {
      await ACTS[act](tb, id, name)
      const t = await tb.task(id)
      const other = name === 'A' ? 'B' : 'A'
      const expected = stage === STAGE ? { [name]: act === 'done' ? status.done : status.skipped, [other]: status.inProgress, Z: status.pending } : { Z: status.inProgress }
      assert.deepEqual([t.procedure.stage, Object.fromEntries(Object.keys(expected).map((n) => [n, stepsOf(t)[n].status]))], [stage, expected], name + ' ' + act + ': ' + json(t.procedure))
    }
  })
})
