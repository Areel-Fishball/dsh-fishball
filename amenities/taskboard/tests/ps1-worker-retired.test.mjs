/**
 * A work session whose DSH is gone for good (the owner, 2027-01-02; DESIGN §50): its owner removed it, or it is a leftover of 1.5.0. Core says so with
 * `targets.gone(targetId)`. The session ends on the board with the reason `retired`, whatever it did last; the task's own session is woken once and told that
 * nothing more comes from it, also when it was told before that the session is idle; then it submits or goes on. Its Project's session hears of it only
 * when the task's own session stops without doing anything. An offline DSH, and a core that does not know `gone`, change nothing.
 * From the requirement alone, over the real row with a stand-in core (./ps1-worker/world.mjs).
 * Techniques: ST (the session's last state -> gone -> the turns after -> restart), DT (core's answer x the target listed or not).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { ROUTE } from './system/constants.mjs'
import { P, REVIEW, T1, TARGET, accepted, fixture, json, procedureTask, restarted, until, withWords, world } from './ps1-worker/world.mjs'

const RETIRED = 'retired'
const WORKER = 'session-fbtest-gone'
const SECOND = WORKER + '-too'
/** What a reminder says of such a session. */
const SAYS = Object.freeze([/no longer exists/i, /nothing more comes from it/i])

/** A core whose targets answer `gone` from `core.gone` and are listed while `core.listed`. */
const over = (core) => (instance) => {
  const { list, onChange } = instance.ui.targets
  return { ...instance, ui: { ...instance.ui, targets: { onChange, list: () => (core.listed ? list() : { ...list(), targets: [] }), gone: (targetId) => core.gone.has(targetId) } } }
}
async function boot(t, { gone = new Set(), ...options } = {}) {
  const core = { gone, listed: true }
  const w = await world(t, { doc: fixture({ led: [T1.own] }), ...options, member: over(core) })
  w.targets = core
  /** The target is removed for good: its record is deleted, so that it is listed no more. */
  w.retire = async () => { core.gone.add(TARGET.targetId); core.listed = false; await w.observe(); await w.settle(12) }
  return w
}
const bindingOf = (w, sessionId) => w.doc().bindings.find((x) => x.sessionId === sessionId)
/** What is told about session `sessionId` among the records `got`: the line that names it, per record. */
const linesAbout = (got, sessionId) => withWords(got, sessionId).map((r) => r.text.split('\n').find((line) => line.includes(sessionId)))
const saysGone = (line) => SAYS.every((words) => words.test(line))
/** The task's next `n` turns; answers the waking records each one got. */
async function turns(w, id, n) {
  const got = []
  for (let i = 0; i < n; i += 1) { got.push((await w.taskTurn(id)).filter((r) => r.wake)); await w.settle(12) }
  return got
}
async function shown(w, id) {
  const response = await w.state.routes.get('GET ' + ROUTE.board)(new Request('http://localhost' + ROUTE.board))
  return (await response.json()).tasks.find((x) => x.id === id)
}

/** [the session's last state, its turns before its DSH goes, whether the task's session was reminded of the session by then]. */
const STATES = Object.freeze([['idle', 0, false], ['idle', 2, true], ['running', 1, false], ['waiting', 1, false]])
for (const [state, before, reminded] of STATES) {
  test('RT1 a session last ' + state + (reminded ? ' its task was reminded of' : '') + ', its DSH gone for good: it ends as retired, one reminder says so, the Project hears nothing by then, and the task can be submitted', async (t) => {
    const w = await boot(t)
    await w.worker(T1.own, WORKER, state)
    const told = (await turns(w, T1.own, before)).flat()
    assert.equal(linesAbout(told, WORKER).length > 0, reminded, 'precondition: reminded: ' + json(told.map((r) => r.text)))
    const project = w.io.project.length
    await w.retire()
    const binding = bindingOf(w, WORKER)
    assert.deepEqual([binding.endReason, typeof binding.endedAt], [RETIRED, 'number'], json(binding))
    assert.equal(w.io.project.length, project, 'the Project\'s session hears nothing')
    const [first] = await turns(w, T1.own, 1)
    assert.equal(first.length, 1, json(first.map((r) => r.text)))
    assert.deepEqual(linesAbout(first, WORKER).map(saysGone), [true], first[0].text)
    assert.deepEqual((await turns(w, T1.own, 2)).flat().map((r) => r.text), [], 'told once')
    accepted(await w.own(T1.own, 'taskboard_submit_own', { taskId: T1.own, review: REVIEW }), 'submitted')
  })
}

test('RT2 the Project\'s session judges the task as before: told once the task\'s own session has read the reminder and stopped without doing anything, not earlier', async (t) => {
  const w = await boot(t)
  await w.worker(T1.own, WORKER, 'running')
  await w.taskTurn(T1.own)
  await w.retire()
  assert.deepEqual(w.stills(T1.own), [])
  await turns(w, T1.own, 1)
  assert.equal(w.stillsRead(await w.projectTurn(P.own), T1.own).length, 1)
})

test('RT3 two sessions of one task on that DSH: both end, and one reminder names both', async (t) => {
  const w = await boot(t)
  await w.worker(T1.own, WORKER, 'running')
  await w.worker(T1.own, SECOND, 'idle')
  await w.retire()
  assert.deepEqual([WORKER, SECOND].map((id) => bindingOf(w, id).endReason), [RETIRED, RETIRED])
  const got = (await turns(w, T1.own, 3)).flat()
  assert.equal(got.length, 1, json(got.map((r) => r.text)))
  for (const id of [WORKER, SECOND]) assert.deepEqual(linesAbout(got, id).map(saysGone), [true], got[0].text)
})

test('RT4 the sessions of a procedure\'s parallel steps end too: one reminder says so of both, and the turn that reads it is the only one that gets any (each open step keeps its own follow-up)', async (t) => {
  const w = await boot(t, { doc: fixture() })
  const { id, workers } = await procedureTask(w)
  await w.retire()
  const sessions = Object.values(workers)
  assert.deepEqual(sessions.map((each) => bindingOf(w, each).endReason), [RETIRED, RETIRED])
  const [first, ...later] = await turns(w, id, 3)
  const about = first.filter((r) => sessions.some((each) => r.text.includes(each)))
  assert.equal(about.length, 1, json(first.map((r) => r.text)))
  for (const each of sessions) assert.deepEqual(linesAbout(about, each).map(saysGone), [true], about[0].text)
  assert.deepEqual(later.flat().map((r) => r.text), [])
})

test('RT5 a leftover of 1.5.0, gone when Fishball starts: its session ends then, with one reminder, and a later restart tells nothing again', async (t) => {
  const old = await boot(t)
  await old.worker(T1.own, WORKER, 'idle')
  await turns(old, T1.own, 2)
  const options = { member: over({ gone: new Set([TARGET.targetId]), listed: false }) }
  const w = await restarted(t, old, options)
  await until(() => bindingOf(w, WORKER).endReason !== undefined, 'ended')
  assert.equal(bindingOf(w, WORKER).endReason, RETIRED)
  const got = (await turns(w, T1.own, 2)).flat()
  assert.deepEqual(got.map((r) => linesAbout([r], WORKER).some(saysGone)), [true], json(got.map((r) => r.text)))
  const again = await restarted(t, w, options)
  assert.deepEqual(withWords((await turns(again, T1.own, 2)).flat(), WORKER), [])
})

/** [the case, whether core has `gone` (it answers false), whether it lists the target]. */
const STAYS = Object.freeze([
  ['offline and listed', true, true], ['known but not listed at the moment', true, false], ['not listed, by an older core without `gone`', false, false],
])
for (const [label, knows, listed] of STAYS) for (const state of ['idle', 'running']) {
  test('RT6 a DSH that is ' + label + ', a session last ' + state + ': it stays on the board, its state unknown, and no reminder says that it is gone', async (t) => {
    const w = await boot(t)
    await w.worker(T1.own, WORKER, state)
    w.targets.listed = listed
    if (!knows) delete w.instance.ui.targets.gone
    await w.connect(false)
    await w.settle(12)
    assert.equal(bindingOf(w, WORKER).endedAt ?? null, null, json(bindingOf(w, WORKER)))
    assert.deepEqual((await shown(w, T1.own)).sessions.map((x) => [x.sessionId, x.state]), [[WORKER, 'unknown']])
    assert.deepEqual(linesAbout((await turns(w, T1.own, 3)).flat(), WORKER).filter(saysGone), [])
  })
}
