/**
 * Watches (docs/design/simple-watch): what a task's manager says to it while the task's own watch runs, from the requirement alone. A message,
 * an answer and an added requirement reach the task's session at once; if it does nothing about them it stands still, which its manager is
 * asked about (updated, DESIGN §46.3: the session is reminded of nothing), exactly as without a watch (the control rows). Setting the watch again, putting a worker to it, asking back or
 * blocking the task is an answer. World: ./simple-watch/world.mjs.
 * Techniques: decision table (what is said x who set the watch; what is said x the answer), state transition (read, answer, new words, Stop,
 * restart), EP (own Project, Default, a task at its steps).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { procedureTask, workerReturns } from './ps1-worker/world.mjs'
import { HOUR, MINUTE, NOTHING, O, P, PROMPT, T1, TOOL, accepted, clone, json, watchBoard, watchWorld } from './simple-watch/world.mjs'

const EVERY = 10
const watch = { prompt: PROMPT, everyMinutes: EVERY }
const WORDS = 'fbtest please use the blue lamp'
const WORKER = 'session-fbtest-words-a'
const [OWN, NONE] = ['its own watch', 'no watch (control)']
const setWatch = async (w, id) => accepted(await w.own(id, TOOL.own, { taskId: id, watch }))
/** Words nobody acted on: no reminder after them, one stillness that stays its manager's to settle. */
const LEFT = Object.freeze({ read: 0, still: 1 })
const QUIET = Object.freeze({ read: 0, still: 0 })

const live = (w, id) => w.deliverable(w.io.task, (record) => record.wake && record.delivery.taskId === id)
/** One completed turn of the task's session: the texts it was woken with. */
const turn = async (w, id, during) => (await w.taskTurn(id, O.completed, during)).filter((record) => record.wake).map(({ text }) => text)
/** Six completed turns, a check that finds nothing among them where the watch runs: what its session read, and what its manager is asked now. */
async function told(w, id) {
  await w.look()
  let read = 0
  for (let i = 0; i < 6; i += 1) {
    read += (await turn(w, id)).length
    if (i !== 1) continue
    await w.pass(EVERY * MINUTE)
    for (const check of w.open()) await check.end(NOTHING)
  }
  return { read, still: w.stills(id).filter(({ state }) => state === 'open').length }
}
/** The turn that reads the words, and does only `during`. */
async function reads(w, id, during) {
  await w.look()
  const texts = await turn(w, id, during)
  assert.equal(texts.filter((text) => text.includes(WORDS)).length, 1, 'the words arrive once: ' + json(texts))
}

// ------------------------------------------------------------------------------------------------------- what is said, and to which task

const managerOf = (w, id) => w.task(id).project_id
const REVIEW = { whatToReview: 'fbtest what', howToVerify: 'fbtest how' }
const SAID = Object.freeze({
  'a message': { say: async (w, { id }) => accepted(await w.act(managerOf(w, id), 'message', { taskId: id, text: WORDS })) },
  'an added requirement': { say: async (w, { id }) => accepted(await w.manage(managerOf(w, id), 'taskboard_append', { id, text: WORDS })) },
  'an added requirement while it awaits its review': {
    before: async (w, { id }) => accepted(await w.own(id, 'taskboard_submit_own', { taskId: id, review: REVIEW })),
    say: async (w, { id }) => accepted(await w.manage(managerOf(w, id), 'taskboard_append', { id, text: WORDS })),
  },
  'the answer to its question': {
    before: async (w, x) => { x.asked = (await w.ask(x.id, undefined, x.left === undefined ? {} : { stepId: x.left })).id },
    say: async (w, { id, asked }) => accepted(await w.act(managerOf(w, id), 'answer', { taskId: id, requestId: asked, text: WORDS })),
  },
})
const [MESSAGE, ADDED, IN_REVIEW, ANSWER] = Object.keys(SAID)
const AT_STEPS = 'a task at two steps'
const TASKS = Object.freeze({ 'a task of a Project': () => ({ id: T1.own }), 'a task of Default': () => ({ id: T1.def }), [AT_STEPS]: procedureTask })
/** The task with `who`'s watch, one turn after it was set, up to just before the words. */
async function arrange(t, what, who, where = 'a task of a Project') {
  const w = await watchWorld(t)
  const x = { ...await TASKS[where](w) }
  await turn(w, x.id)
  if (who === OWN) await setWatch(w, x.id)
  await SAID[what].before?.(w, x)
  await turn(w, x.id)
  await w.look()
  if (who === OWN) assert.equal(live(w, x.id).length, 0, 'precondition: it only waits for its watch')
  return { w, x, id: x.id }
}
async function said(t, what, who, where) {
  const all = await arrange(t, what, who, where)
  await SAID[what].say(all.w, all.x)
  return all
}

for (const where of Object.keys(TASKS)) for (const what of Object.keys(SAID)) {
  if (where === AT_STEPS && what === IN_REVIEW) continue
  for (const who of [OWN, NONE]) {
    test('SW-MGR-01 ' + where + ', ' + who + ', its manager sends ' + what + ', and its session does nothing: it reads that once and stands still, which its manager is asked about', async (t) => {
      const { w, id } = await said(t, what, who, where)
      await reads(w, id)
      assert.deepEqual(await told(w, id), LEFT)
      if (who === OWN) assert.equal(w.watch(id).state, 'armed', 'its watch goes on')
    })
  }
}

// ------------------------------------------------------------------------------------------------------- the answers

const returned = async (w) => {
  w.io.workers.set(WORKER, 'idle')
  await workerReturns(w, WORKER, { outcome: O.completed, finalMessage: { text: 'fbtest all done', truncated: false } })
}
const ANSWERS = Object.freeze({
  'sets its watch again': { act: setWatch },
  'keeps its watch as it is': { act: async (w, id) => accepted(await w.own(id, TOOL.own, { taskId: id, watch: {} })) },
  'puts a worker to it, which returns': { act: (w, id) => w.worker(id, WORKER, 'running'), after: returned },
  'asks its manager back': { act: (w, id) => w.ask(id) },
  'blocks the task': { act: async (w, id) => accepted(await w.own(id, 'taskboard_block_own', { taskId: id, block: { reason: 'fbtest wait', hook: { kind: 'time', at: Date.now() + 5000 * HOUR } } })) },
})
for (const what of [MESSAGE, ADDED, ANSWER]) for (const [answer, { act, after }] of Object.entries(ANSWERS)) {
  test('SW-MGR-02 its manager sends ' + what + '; its session reads it and ' + answer + ': it only waits from then on', async (t) => {
    const { w, id } = await said(t, what, OWN)
    await reads(w, id, () => act(w, id))
    await after?.(w)
    assert.deepEqual(await told(w, id), QUIET)
  })
}
test('SW-MGR-02 its session sets its watch again only in a later turn: that ends the stillness it was, and it only waits from then on', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN)
  await reads(w, id)
  assert.equal(w.stills(id).filter(({ state }) => state === 'open').length, 1, 'precondition: its manager is asked')
  assert.deepEqual(await turn(w, id, () => setWatch(w, id)), [], 'it is reminded of nothing')
  assert.deepEqual(await told(w, id), QUIET)
})
test('SW-MGR-02 a task at two steps; its session reads the message and sets its watch again: it only waits, whichever step is due', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN, AT_STEPS)
  await reads(w, id, () => setWatch(w, id))
  assert.deepEqual(await told(w, id), QUIET)
})
test('SW-MGR-03 answered once, its manager writes again: the new words are due as the first were', async (t) => {
  const { w, x, id } = await said(t, MESSAGE, OWN)
  await reads(w, id, () => setWatch(w, id))
  assert.deepEqual(await told(w, id), QUIET, 'after its answer')
  await SAID[MESSAGE].say(w, x)
  await reads(w, id)
  assert.deepEqual(await told(w, id), LEFT)
})
for (const what of [MESSAGE, ADDED, ANSWER]) {
  test('SW-MGR-04 its session sets its watch before it read ' + what + ': that is no answer, left so the task stands still', async (t) => {
    const { w, id } = await said(t, what, OWN)
    await setWatch(w, id)
    await reads(w, id)
    assert.deepEqual(await told(w, id), LEFT)
  })
}
test('SW-MGR-04 two messages, the watch set after only the first was read: the second is still due', async (t) => {
  const { w, x, id } = await said(t, MESSAGE, OWN)
  await reads(w, id, async () => { await SAID[MESSAGE].say(w, x); await setWatch(w, id) })
  await reads(w, id)
  assert.deepEqual(await told(w, id), LEFT)
})

// ------------------------------------------------------------------------------------------------------- the words on their way

test('SW-MGR-05 the owner stops the turn that took the message, before it was read: it comes again once they let the task go on, and is still due', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN)
  await w.look()
  assert.equal((await w.dismiss(id)).length, 1, 'taken')
  await w.taskTurn(id, O.stopped)
  assert.equal(live(w, id).length, 0, 'nothing while it is stopped')
  await w.ownerSays(id)
  await reads(w, id)
  assert.deepEqual(await told(w, id), LEFT)
})
test('SW-MGR-05 the board is opened again after the words were read: they still stand, so its session is told once by that start and then stands still', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN)
  await reads(w, id, () => { w.stopRow() })
  const later = await watchBoard(t, { doc: clone(w.doc()) })
  assert.deepEqual(await told(later, id), { ...LEFT, read: 1 })
})
test('SW-MGR-06 a worker stands idle, its return delivered, when the message comes: the message is due', async (t) => {
  const { w, x, id } = await arrange(t, MESSAGE, OWN)
  await w.worker(id, WORKER, 'running')
  await returned(w)
  await turn(w, id)
  assert.deepEqual(await told(w, id), QUIET, 'precondition')
  await SAID[MESSAGE].say(w, x)
  await reads(w, id)
  assert.deepEqual(await told(w, id), LEFT)
})
test('SW-MGR-06 a worker is at work when the message comes, and returns after its session read it: the words may be with that worker, so nobody is asked about a stillness', async (t) => {
  const { w, x, id } = await arrange(t, MESSAGE, OWN)
  await w.worker(id, WORKER, 'running')
  await SAID[MESSAGE].say(w, x)
  await reads(w, id)
  await returned(w)
  assert.deepEqual(await told(w, id), QUIET)
})
test('SW-MGR-07 what its manager does to the card besides (its note, the watch) is nothing said to its session: it is no stillness', async (t) => {
  const { w, id } = await arrange(t, MESSAGE, OWN)
  accepted(await w.change(id, { note: 'fbtest note' }))
  accepted(await w.change(id, { watch: { everyMinutes: EVERY + 1 } }))
  await w.look()
  assert.equal(live(w, id).length, 0)
  assert.deepEqual(await told(w, id), QUIET)
})

// ------------------------------------------------------------------------------------------------------- its own words

const ownAdded = async (w, id) => accepted(await w.own(id, 'taskboard_append_own', { taskId: id, text: WORDS }))
for (const where of Object.keys(TASKS)) {
  test('SW-MGR-08 ' + where + ' adds a requirement to its own card and goes on waiting for its watch: it reads it once, and that is no stillness', async (t) => {
    const { w, id } = await arrange(t, MESSAGE, OWN, where)
    await turn(w, id, async () => { await ownAdded(w, id); accepted(await w.own(id, TOOL.own, { taskId: id, watch: {} })) })
    await reads(w, id)
    assert.deepEqual(await told(w, id), QUIET)
  })
}
test('SW-MGR-08 its own addition, taken by a turn the owner stopped before it was read, comes again and is still not its manager\'s', async (t) => {
  const { w, id } = await arrange(t, MESSAGE, OWN)
  await ownAdded(w, id)
  await w.look()
  assert.equal((await w.dismiss(id)).length, 1, 'taken')
  await w.taskTurn(id, O.stopped)
  await w.ownerSays(id)
  await reads(w, id)
  assert.deepEqual(await told(w, id), QUIET)
})
test('SW-MGR-08 its own addition after its manager\'s message does not end what that message asks: it is still due', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN)
  await reads(w, id, () => ownAdded(w, id))
  await reads(w, id)
  assert.deepEqual(await told(w, id), LEFT)
})
