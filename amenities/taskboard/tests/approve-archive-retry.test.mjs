// An approved task whose session DSH could not archive (requirement only): the card is done, but nobody was told and it cannot be reopened. The
// board tries again by itself, less and less often, until it is archived; then main is told once and the task can be reopened, without a restart.
// Level: the real store, service and scheduler over ./l09/world.mjs. Techniques: state transition (fails, fails again, works), BVA (the wait), EP
// (another task closed meanwhile, the start of a board whose recovery fails, a board that is gone).
import assert from 'node:assert/strict'
import test from 'node:test'
import { CORE_MODE, L09, createCoreState, openL09, wakeEvents } from './l09/world.mjs'
import { STATUS, json } from './v4-support.mjs'

const FIRST = 30_000
const HOUR = 3_600_000
async function approved(t, { archive = CORE_MODE.fail } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const state = createCoreState()
  const w = await openL09(t, { state, options: { reopen: { mode: 'ok' } } })
  const id = await w.add(L09.title('retry'))
  const own = await w.bindTask(id, L09.taskSession('retry'))
  const reviewId = await w.fileReview(id, L09.review('retry'))
  await w.tick(); await w.settle()
  w.core.options.archive.mode = archive
  const out = await w.approve(id, reviewId)
  await w.settle()
  return { w, id, own, state, out }
}
const pass = async (t, w, ms) => { t.mock.timers.tick(ms); await w.settle(); await w.tick(); await w.settle() }
/** The approval's notices on main's lane (its other wakes are reminders from before). */
const told = (w) => wakeEvents(w.mainCalls).filter(({ key }) => key.startsWith('owner:')).length
const tries = (w) => w.core.calls.archive.length
function finished({ w, id, own, state }) {
  assert.deepEqual([w.doc().closing ?? null, state.archived.has(own), w.task(id).status, told(w)], [null, true, STATUS.done, 1], json(w.doc().closing))
}

for (const mode of [CORE_MODE.fail, CORE_MODE.throw, CORE_MODE.unverified]) {
  test('ARCHIVE-RETRY-ST-01 the archive (' + mode + ') fails at the approval: not told and not tried before 30 s; the try after it works, main is told once, the task can be reopened', async (t) => {
    const all = await approved(t, { archive: mode })
    const { w, id } = all
    assert.deepEqual([all.out?.ok === true, tries(w), told(w)], [false, 1, 0], 'precondition')
    w.core.options.archive.mode = CORE_MODE.ok
    await pass(t, w, FIRST - 1)
    assert.equal(tries(w), 1)
    await pass(t, w, 1)
    finished(all)
    await pass(t, w, 24 * HOUR)
    assert.deepEqual([tries(w), told(w)], [2, 1], 'no more after that')
    const again = await w.service.reopen({ taskId: id, expectedVersion: w.task(id).version, instruction: 'fbtest once more' })
    assert.equal(again?.ok, true, json(again))
  })
}
test('ARCHIVE-RETRY-ST-02 it goes on failing: tried less and less often, at last once an hour, and still finished when it works', async (t) => {
  const all = await approved(t)
  const { w } = all
  for (const [ms, count] of [[FIRST, 2], [60_000, 3], [300_000, 4], [900_000, 5], [HOUR, 6], [HOUR - 1, 6], [1, 7]]) {
    await pass(t, w, ms)
    assert.equal(tries(w), count, 'after ' + ms)
  }
  w.core.options.archive.mode = CORE_MODE.ok
  await pass(t, w, HOUR)
  finished(all)
})
test('ARCHIVE-RETRY-EP-01 another task is closed meanwhile: both are finished', async (t) => {
  const all = await approved(t)
  const { w } = all
  const other = await w.add(L09.title('other'))
  await w.bindTask(other, L09.taskSession('other'))
  assert.equal((await w.update({ id: other, status: STATUS.dropped }))?.ok, true)
  w.core.options.archive.mode = CORE_MODE.ok
  await pass(t, w, FIRST)
  finished(all)
  assert.deepEqual([w.doc().closings ?? [], w.task(other).status], [[], STATUS.dropped])
})
test('ARCHIVE-RETRY-EP-02 the board starts again and its recovery fails too: it is tried again without one more start', async (t) => {
  const { w, id, own, state } = await approved(t)
  const doc = JSON.parse(JSON.stringify(w.doc()))
  w.dispose()
  const later = await openL09(t, { doc, state, options: { archive: { mode: CORE_MODE.fail } } })
  await later.recoverClose(); await later.settle()
  assert.equal(tries(later), 1)
  later.core.options.archive.mode = CORE_MODE.ok
  await pass(t, later, FIRST)
  finished({ w: later, id, own, state })
})
